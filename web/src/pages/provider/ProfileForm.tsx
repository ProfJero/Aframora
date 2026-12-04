import { useState, type FormEvent } from 'react';
import { Alert } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { PROVIDER_TYPE_LABELS } from '../../lib/format';
import { errorMessage, supabase } from '../../lib/supabase';
import type { ProviderProfile, ProviderType } from '../../lib/types';

const PHONE_RE = /^\+?[0-9 ]{9,16}$/;

export default function ProfileForm({ existing, onSaved }: { existing: ProviderProfile | null; onSaved: () => void }) {
  const { session, refresh } = useAuth();
  const [f, setF] = useState({
    provider_type: (existing?.provider_type ?? 'hostel_manager') as ProviderType,
    display_name: existing?.display_name ?? '',
    phone: existing?.phone ?? '',
    whatsapp: existing?.whatsapp ?? '',
    email: existing?.email ?? session?.user.email ?? '',
    description: existing?.description ?? '',
    operating_area: existing?.operating_area ?? '',
    agent_licence_no: existing?.agent_licence_no ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upd = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!PHONE_RE.test(f.phone.trim())) return setError('Enter a valid phone number, e.g. 024 123 4567');
    if (f.whatsapp && !PHONE_RE.test(f.whatsapp.trim())) return setError('Enter a valid WhatsApp number');
    setBusy(true);
    setError(null);
    const row = {
      provider_type: f.provider_type,
      display_name: f.display_name.trim(),
      phone: f.phone.trim(),
      whatsapp: f.whatsapp.trim() || null,
      email: f.email.trim() || null,
      description: f.description.trim() || null,
      operating_area: f.operating_area.trim() || null,
      agent_licence_no: f.provider_type === 'agent' ? f.agent_licence_no.trim() || null : null,
    };
    const { error } = existing
      ? await supabase.from('provider_profiles').update(row).eq('user_id', existing.user_id)
      : await supabase.from('provider_profiles').insert({ ...row, user_id: session!.user.id });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    await refresh();
    onSaved();
  };

  return (
    <form onSubmit={onSubmit} className="card space-y-4 p-5">
      <div>
        <span className="label">I am a…</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(PROVIDER_TYPE_LABELS) as ProviderType[]).map((t) => (
            <label key={t} className={`cursor-pointer rounded-lg border p-3 text-sm ${f.provider_type === t ? 'border-brand-800 bg-brand-50' : 'border-stone-300'}`}>
              <input type="radio" className="mr-2" checked={f.provider_type === t} onChange={() => upd('provider_type', t)} />
              {PROVIDER_TYPE_LABELS[t]}
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label">Display or business name (shown to students)</label>
          <input className="input" required minLength={2} maxLength={80} value={f.display_name} onChange={(e) => upd('display_name', e.target.value)} placeholder="e.g. Sunrise Hostel Management" />
        </div>
        <div>
          <label className="label">Phone number</label>
          <input className="input" required inputMode="tel" value={f.phone} onChange={(e) => upd('phone', e.target.value)} placeholder="024 123 4567" />
        </div>
        <div>
          <label className="label">WhatsApp number (if different)</label>
          <input className="input" inputMode="tel" value={f.whatsapp} onChange={(e) => upd('whatsapp', e.target.value)} placeholder="Leave blank to use phone" />
        </div>
        <div>
          <label className="label">Email (optional)</label>
          <input className="input" type="email" value={f.email} onChange={(e) => upd('email', e.target.value)} />
        </div>
        <div>
          <label className="label">Main operating area</label>
          <input className="input" value={f.operating_area} onChange={(e) => upd('operating_area', e.target.value)} placeholder="e.g. Amamoma, Kwaprow" />
        </div>
        {f.provider_type === 'agent' && (
          <div className="sm:col-span-2">
            <label className="label">Real Estate Agency Council licence number</label>
            <input className="input" value={f.agent_licence_no} onChange={(e) => upd('agent_licence_no', e.target.value)} />
            <p className="mt-1 text-xs text-stone-500">Shown to students. Agents without a licence number are labelled clearly.</p>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="label">Short description (optional)</label>
          <textarea className="input" rows={3} maxLength={1000} value={f.description} onChange={(e) => upd('description', e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-stone-500">
        Your phone and WhatsApp numbers are shown on your approved listings so students can contact you directly.
      </p>
      {error && <Alert kind="error">{error}</Alert>}
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : existing ? 'Save profile' : 'Continue'}</button>
    </form>
  );
}
