import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MedicalEntry from './MedicalEntry';
import { AsyncView, Button, Panel, Pager, SearchBox, Table } from '../ui';
import { petsApi } from '../../api/endpoints';
import useAsync from '../../hooks/useAsync';
import useDebounced from '../../hooks/useDebounced';
import { formatAge } from '../../lib/format';

function Timeline({ petId }) {
  const [page, setPage] = useState(0);
  const pet = useAsync(() => petsApi.get(petId), [petId]);
  const history = useAsync(() => petsApi.medicalHistory(petId, { page, size: 5 }), [petId, page]);
  return <>
    <AsyncView state={pet}>{(data) => <p className="ui-muted">Bệnh án của <strong>{data.name}</strong> ({data.speciesName}{data.breed ? `, ${data.breed}` : ''}, {formatAge(data.dateOfBirth)}) · Mã {data.petCode}{data.notes ? ` · Lưu ý: ${data.notes}` : ''}</p>}</AsyncView>
    <AsyncView state={history} isEmpty={(data) => data.items.length === 0} empty="Thú cưng này chưa có đợt khám nào.">
      {(data) => <>{data.items.map((entry) => <MedicalEntry key={entry.visit.id} entry={entry} />)}<Pager page={data} onChange={setPage} /></>}
    </AsyncView>
  </>;
}

/** Tra cứu bệnh án trọn đời (UC-13, FR-63) cho lễ tân, bác sĩ, quản trị: tìm thú cưng theo tên / mã / SĐT chủ nuôi rồi chọn đợt khám. */
export default function HistoryLookup() {
  const [params, setParams] = useSearchParams();
  const petId = params.get('petId');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(0);
  const search = useDebounced(keyword);
  // Gõ đúng số điện thoại (10 số) thì tìm theo SĐT chủ nuôi, giống trang Thú cưng của lễ tân
  const term = search.trim();
  const byPhone = /^0\d{9}$/.test(term);
  const pets = useAsync(() => petsApi.list({ keyword: byPhone ? undefined : term, ownerPhone: byPhone ? term : undefined, page, size: 8 }), [term, page], { skip: term.length < 2 });
  const found = term.length >= 2 ? pets.data?.items || [] : [];
  return <>
    <Panel title="Tìm thú cưng" subtitle="Nhập tên, mã thú cưng (từ 2 ký tự) hoặc đủ số điện thoại chủ nuôi.">
      <SearchBox value={keyword} onChange={(value) => { setKeyword(value); setPage(0); }} placeholder="Tên, mã (PET-…) hoặc SĐT chủ nuôi" label="Tìm thú cưng" />
      {pets.loading && <p className="ui-muted">Đang tìm…</p>}
      {found.length > 0 && <div style={{ marginTop: 12 }}><Table caption="Kết quả tìm kiếm" rows={found} columns={[
        { title: 'Thú cưng', render: (row) => <><strong>{row.name}</strong><small>{row.petCode}</small></> },
        { title: 'Loài', render: (row) => `${row.speciesName}${row.breed ? ` · ${row.breed}` : ''}` },
        { title: 'Chủ nuôi', render: (row) => <>{row.ownerName || '—'}<small>{row.ownerPhone}</small></> },
        { title: '', align: 'right', render: (row) => <Button className="small primary" onClick={() => setParams({ petId: row.id })}>Xem bệnh án</Button> }]} /><Pager page={pets.data} onChange={setPage} /></div>}
      {term.length >= 2 && !pets.loading && found.length === 0 && <p className="ui-muted">Không tìm thấy thú cưng nào.</p>}
    </Panel>
    {petId && <Timeline key={petId} petId={petId} />}
  </>;
}
