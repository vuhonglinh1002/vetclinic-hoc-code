import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import IntakePage from './Reception/IntakePage';
import AppointmentsPage from './Reception/AppointmentsPage';
import DispatchPage from './Reception/QueuePage';
import InvoiceDetailPage from './Reception/InvoiceDetailPage';
import ParaclinicQueuePage from './Paraclinic/QueuePage';
import OwnerPetPicker from '../components/shared/OwnerPetPicker';
import { InvoiceEditor } from '../components/shared/MedicineSale';
import { appointmentsApi, billingApi, paraclinicApi, petsApi, queueTicketsApi, usersApi, visitsApi } from '../api/endpoints';

// Các luồng rẽ nhánh / ngoại lệ của đặc tả use case mà giao diện phải xử lý (API giả lập)
jest.mock('../api/endpoints', () => {
  const group = (...names) => Object.fromEntries(names.map((name) => [name, jest.fn()]));
  return {
    appointmentsApi: group('list', 'get', 'confirm', 'cancel'), billingApi: group('updateMedicineInvoiceItems', 'confirmMedicinePayment', 'cancelMedicineInvoice'),
    paraclinicApi: group('labQueue', 'imagingQueue', 'sampleCollected', 'cancel'), petsApi: group('list'), queueTicketsApi: group('callNext', 'call', 'start'), usersApi: group('list'),
    visitsApi: group('queue', 'list', 'get', 'checkIn', 'serviceInvoices', 'confirmServicePayment', 'unassignDoctor'),
  };
});
jest.mock('../layouts/StaffLayout', () => ({ __esModule: true, default: ({ children }) => <div>{children}</div> }));
jest.mock('../contexts/NotificationContext', () => ({ useNotificationEvents: () => {} }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', fullName: 'Thu ngân' } }) }));
jest.mock('../components/shared/PrintDocuments', () => ({ MedicineInvoicePrintDialog: () => null, PrescriptionPrintDialog: () => null }));

const page = (items) => ({ items, totalElements: items.length, totalPages: 1, page: 0, last: true });
const failure = (message) => Object.assign(new Error(message), { status: 409 });
const button = (name) => screen.getByRole('button', { name, hidden: true });
const click = async (name) => { await act(async () => { fireEvent.click(button(name)); }); };
const show = (element) => render(<MemoryRouter>{element}</MemoryRouter>);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = HTMLDialogElement.prototype.showModal || function open() { this.open = true; };
  HTMLDialogElement.prototype.close = HTMLDialogElement.prototype.close || function close() { this.open = false; };
});
beforeEach(() => {
  [appointmentsApi, billingApi, paraclinicApi, petsApi, queueTicketsApi, usersApi, visitsApi].forEach((api) => Object.values(api).forEach((fn) => fn.mockReset()));
  petsApi.list.mockResolvedValue(page([]));
});

test('UC-02: chủ nuôi bị khóa không chọn được khi đặt lịch hộ, nhưng vẫn chọn được khi tiếp nhận tại quầy', async () => {
  usersApi.list.mockResolvedValue(page([{ id: 'o1', fullName: 'Lan', phoneNumber: '0912000008', status: 'LOCKED' }]));
  const type = () => fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Lan' } });
  const booking = render(<OwnerPetPicker value={{}} onChange={() => {}} activeOwnerOnly />);
  type();
  expect(await screen.findByText('Đã khóa')).toBeTruthy();
  expect(button('Chọn').disabled).toBe(true);
  booking.unmount();
  render(<OwnerPetPicker value={{}} onChange={() => {}} />);
  type();
  expect(await screen.findByText('Đã khóa')).toBeTruthy();
  expect(button('Chọn').disabled).toBe(false);
});

test('UC-03 (4.1): lịch đã được người khác xử lý thì báo trạng thái mới nhất và tải lại danh sách', async () => {
  appointmentsApi.list.mockResolvedValue(page([{ id: 'a1', appointmentCode: 'APT-1', status: 'PENDING', petName: 'Lu', appointmentDate: '2026-12-20', startTime: '08:00:00', endTime: '08:30:00' }]));
  appointmentsApi.confirm.mockRejectedValue(failure('Lịch không còn chờ xác nhận'));
  appointmentsApi.get.mockResolvedValue({ id: 'a1', status: 'CANCELLED' });
  show(<AppointmentsPage />);
  await screen.findByText('APT-1');
  await click('Xác nhận');
  expect(await screen.findByText(/Lịch không còn chờ xác nhận \(APT-1 hiện là: Đã hủy\)/)).toBeTruthy();
  expect(appointmentsApi.list).toHaveBeenCalledTimes(2);
});

const todayList = page([{ id: 'a1', appointmentCode: 'APT-1', petName: 'Lu', ownerName: 'Hoàng Thị Lan', ownerPhone: '0912000008', startTime: '08:00:00' },
  { id: 'a2', appointmentCode: 'APT-2', petName: 'Milo', ownerName: 'Nam', ownerPhone: '0912000009', startTime: '09:00:00' }]);
const checkIn = async (emergency) => {
  appointmentsApi.list.mockResolvedValue(todayList);
  visitsApi.queue.mockResolvedValue({ doctors: [] });
  visitsApi.checkIn.mockResolvedValue({ id: 'v1', visitCode: 'VIS-1', petName: 'Lu', speciesName: 'Mèo', emergency, ticket: null });
  show(<IntakePage />);
  fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'hoang' } });
  expect(screen.queryByText('Milo')).toBeNull();
  await click('Chọn');
  await click('Tiếp nhận');
  await screen.findByText('Đã tiếp nhận');
};
test('UC-04 (bước 1, 3.a): tìm lịch trong ngày; ca cấp cứu không yêu cầu nộp phí khám trước', async () => {
  await checkIn(true);
  expect(screen.getByText(/Đang tự động phát phiếu ưu tiên cao nhất/)).toBeTruthy();
  expect(screen.queryByText('Thu phí khám')).toBeNull();
});
test('UC-04: ca thường vẫn phải nộp phí khám trước', async () => {
  await checkIn(false);
  expect(screen.getByText(/Nộp phí khám xong sẽ được phát phiếu/)).toBeTruthy();
  expect(screen.getByText('Thu phí khám')).toBeTruthy();
});

test('UC-05 (3.b): gỡ phân công được ca đang chờ nộp phí khám', async () => {
  visitsApi.queue.mockResolvedValue({ doctors: [], unassigned: [], awaitingPayment: [{ id: 'v1', petName: 'Lu', doctorId: 'd1', doctorName: 'BS Tiến', checkedInAt: new Date().toISOString() }, { id: 'v2', petName: 'Milo', doctorId: null, checkedInAt: new Date().toISOString() }] });
  visitsApi.list.mockResolvedValue(page([]));
  visitsApi.unassignDoctor.mockResolvedValue({});
  show(<DispatchPage />);
  await screen.findByText('BS Tiến');
  await click('Gỡ');
  expect(visitsApi.unassignDoctor).toHaveBeenCalledWith('v1');
});

test('UC-07 (4.1) / UC-08 (6.1): phiếu đã được kỹ thuật viên khác bắt đầu thì báo lỗi và tải lại hàng đợi', async () => {
  paraclinicApi.labQueue.mockResolvedValue([{ ticketId: 't1', ticketNo: 1, serviceDetailId: 's1', status: 'PENDING', petName: 'Lu', serviceName: 'CBC' }]);
  queueTicketsApi.start.mockRejectedValue(failure('Phiếu đã bắt đầu'));
  show(<ParaclinicQueuePage kind="lab" />);
  await screen.findByText('Lu');
  await click('Bắt đầu');
  expect(await screen.findByText('Phiếu đã bắt đầu')).toBeTruthy();
  await waitFor(() => expect(paraclinicApi.labQueue).toHaveBeenCalledTimes(2));
});

test('UC-10 (6.1): hóa đơn đã được thu ở nơi khác thì báo lỗi và tải lại bảng kê', async () => {
  const invoice = { id: 'i1', serviceName: 'Khám', paymentStatus: 'PENDING', requiresPrepayment: true, payableAmount: 100000, discountAmount: 0, unitPrice: 100000, vatRate: 0, quantity: 1 };
  visitsApi.get.mockResolvedValue({ id: 'v1', petName: 'Lu', speciesName: 'Mèo' });
  visitsApi.serviceInvoices.mockResolvedValueOnce({ visitStatus: 'WAITING', visitCode: 'VIS-1', invoices: [invoice], tickets: [] })
    .mockResolvedValue({ visitStatus: 'WAITING', visitCode: 'VIS-1', invoices: [{ ...invoice, paymentStatus: 'PAID' }], tickets: [] });
  visitsApi.confirmServicePayment.mockRejectedValue(failure('Đã thu trước đó'));
  visitsApi.prescription = jest.fn().mockResolvedValue(null);
  billingApi.medicineInvoicesByVisit = jest.fn().mockResolvedValue([]);
  render(<MemoryRouter initialEntries={['/v1']}><Routes><Route path="/:invoiceId" element={<InvoiceDetailPage />} /></Routes></MemoryRouter>);
  await screen.findByRole('button', { name: 'Thu 1 hóa đơn đã chọn' });
  await click('Thu 1 hóa đơn đã chọn');
  await click('Đã thu tiền');
  expect(await screen.findByText('Đã thu trước đó')).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Thu 0 hóa đơn đã chọn' })).toBeTruthy();
});

const medicineInvoice = { id: 'm1', invoiceCode: 'MINV-1', paymentStatus: 'PENDING', discountAmount: '0.00', payableAmount: 50000, items: [{ id: 1, medicineId: 'med1', medicineName: 'Clavamox', quantity: 5, prescribedQuantity: 5, stockQuantity: 20, minStockAlert: 1, unit: 'viên', unitPrice: 10000, vatRate: 0, amountBeforeVat: 50000, vatAmount: 0 }] };
test('UC-11 (bước 3, 5): còn thay đổi chưa lưu thì chưa thu tiền được', async () => {
  render(<InvoiceEditor invoice={medicineInvoice} onChanged={() => {}} />);
  expect(button('Thu tiền thuốc').disabled).toBe(false);
  const quantity = screen.getByLabelText('Số lượng Clavamox');
  fireEvent.change(quantity, { target: { value: '3' } });
  expect(button('Thu tiền thuốc').disabled).toBe(true);
  expect(screen.getByText(/trước khi thu tiền/)).toBeTruthy();
  fireEvent.change(quantity, { target: { value: '5' } });
  expect(button('Thu tiền thuốc').disabled).toBe(false);
  fireEvent.change(screen.getByLabelText(/Giảm giá/), { target: { value: '1000' } });
  expect(button('Thu tiền thuốc').disabled).toBe(true);
});
test('UC-11 (6.1, 6.2): thu tiền bị từ chối thì báo lỗi và tải lại hóa đơn', async () => {
  billingApi.confirmMedicinePayment.mockRejectedValue(failure('Hóa đơn đã xử lý'));
  const onChanged = jest.fn();
  render(<InvoiceEditor invoice={medicineInvoice} onChanged={onChanged} />);
  await click('Thu tiền thuốc');
  await click('Đã thu tiền');
  expect(await screen.findByText('Hóa đơn đã xử lý')).toBeTruthy();
  expect(onChanged).toHaveBeenCalledTimes(1);
});
