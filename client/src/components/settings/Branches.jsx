import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import DataTable from '../ui/DataTable';

export default function Branches({ branches, onSaved }) {
  const [name, setName] = useState(''); const [city, setCity] = useState('');
  const add = async () => { try { await api.post('/api/org/branches', { name: name.trim(), city: city || undefined }); setName(''); setCity(''); toast.success('Branch added'); onSaved(); } catch (e) { toast.error(e.message); } };
  return (<>
    <div className="toolbar"><input type="text" placeholder="Branch name" value={name} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 220 }} />
      <input type="text" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} style={{ maxWidth: 180 }} /><button className="btn btn-gold btn-sm" onClick={add}>Add branch</button></div>
    <DataTable title="Branches" rows={branches} cols={[{ key: 'name', label: 'Branch' }, { key: 'city', label: 'City' }]} />
  </>);
}
