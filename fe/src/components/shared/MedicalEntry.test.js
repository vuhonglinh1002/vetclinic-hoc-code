import { act, fireEvent, render, screen } from '@testing-library/react';
import MedicalEntry, { ImagingResults } from './MedicalEntry';
import { paraclinicApi } from '../../api/endpoints';

jest.mock('../../api/endpoints', () => ({ paraclinicApi: { attachmentUrl: jest.fn() } }));

const imaging = [{ id: 'r1', description: 'Mô tả siêu âm', conclusion: 'Bình thường', attachments: [{ id: 'a1', fileName: 'usg.png', contentType: 'image/png', fileSize: 1024 }] }];
const entry = { doctorName: 'BS Tiến', prescription: null, visit: { id: 'v1', visitCode: 'VIS-1', status: 'COMPLETED', imagingResults: imaging } };
const signedFor = (milliseconds) => ({ url: '/files/imaging/a.png?sig=x', expiresAt: new Date(Date.now() + milliseconds).toISOString() });
const flush = () => act(() => Promise.resolve());

beforeEach(() => { paraclinicApi.attachmentUrl.mockReset(); });
afterEach(() => { jest.useRealTimers(); });

test('đợt khám thu gọn; chọn mới hiện chi tiết, ảnh chỉ tải khi bấm Xem ảnh', async () => {
  paraclinicApi.attachmentUrl.mockResolvedValue(signedFor(3600000));
  render(<MedicalEntry entry={entry} />);
  expect(screen.queryByText('Mô tả siêu âm')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết' }));
  expect(screen.getByText('Mô tả siêu âm')).toBeTruthy();
  expect(paraclinicApi.attachmentUrl).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh usg.png' }));
  await flush();
  expect(paraclinicApi.attachmentUrl).toHaveBeenCalledWith('a1');
  expect(screen.getByRole('img', { name: 'Ảnh kết quả usg.png' })).toBeTruthy();
});

test('liên kết hết hạn thì báo và cho bấm xem lại', async () => {
  jest.useFakeTimers();
  paraclinicApi.attachmentUrl.mockResolvedValue(signedFor(60000));
  render(<ImagingResults results={imaging} onDemand />);
  fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh usg.png' }));
  await flush();

  act(() => { jest.advanceTimersByTime(61000); });
  expect(screen.getByText('Liên kết xem usg.png đã hết hạn.')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByRole('button', { name: 'Xem ảnh usg.png' })).toBeTruthy();
});

test('màn hình khám (không onDemand) vẫn hiện ảnh ngay', async () => {
  paraclinicApi.attachmentUrl.mockResolvedValue(signedFor(3600000));
  render(<ImagingResults results={imaging} />);
  await flush();
  expect(screen.getByRole('img', { name: 'Ảnh kết quả usg.png' })).toBeTruthy();
});
