import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, PageTitle, Spinner, StatusBadge, toast } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { PERIOD_OPTIONS, PHOTO_CATEGORY_LABELS, TYPE_LABELS, formatPrice } from '../../lib/format';
import { deleteListingPhoto, mediaConfig, uploadListingPhoto } from '../../lib/media';
import { errorMessage, photoUrl, supabase } from '../../lib/supabase';
import {
  LISTING_SELECT,
  type AccommodationType,
  type ListingFull,
  type ListingPhoto,
  type PaymentPeriod,
  type PhotoCategory,
  type RoomType,
} from '../../lib/types';
import { useLookups } from '../../lib/useLookups';

const MAX_PHOTOS = 24;
const STEPS = ['Basics', 'Location', 'Rooms & prices', 'Facilities', 'Photos', 'Review'] as const;
const PHOTO_STEP = 4;

interface FormState {
  title: string;
  accommodation_type: AccommodationType;
  description: string;
  area_id: string; // '' | id | 'other'
  area_other: string;
  location_detail: string;
  distance_note: string;
  additional_charges: string;
  utilities_included: '' | 'yes' | 'no';
  advance_note: string;
}

const emptyRoom = (i: number): RoomType => ({
  label: '',
  occupants: 1,
  price_ghs: 0,
  payment_period: 'academic_year',
  period_note: null,
  available_beds: null,
  sort_order: i,
});

const roomSig = (r: RoomType) =>
  JSON.stringify([r.label, r.occupants, Number(r.price_ghs), r.payment_period, r.period_note ?? null, r.available_beds ?? null, r.sort_order]);

export default function ListingEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { session } = useAuth();
  const { areas, facilities } = useLookups();

  const [original, setOriginal] = useState<ListingFull | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [f, setF] = useState<FormState>({
    title: '',
    accommodation_type: 'hostel',
    description: '',
    area_id: '',
    area_other: '',
    location_detail: '',
    distance_note: '',
    additional_charges: '',
    utilities_included: '',
    advance_note: '',
  });
  const [rooms, setRooms] = useState<RoomType[]>([emptyRoom(0)]);
  const [selectedFacilities, setSelectedFacilities] = useState<number[]>([]);
  const [photos, setPhotos] = useState<ListingPhoto[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const step = Math.min(STEPS.length - 1, Math.max(0, Number(params.get('step') ?? 0) || 0));
  const goStep = (s: number) => {
    setError(null);
    setParams({ step: String(s) }, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const load = async (listingId: string) => {
    const { data, error } = await supabase.from('listings').select(LISTING_SELECT).eq('id', listingId).maybeSingle();
    setLoading(false);
    if (error || !data) return setError(error ? errorMessage(error) : 'Listing not found');
    const l = data as unknown as ListingFull;
    setOriginal(l);
    setF({
      title: l.title,
      accommodation_type: l.accommodation_type,
      description: l.description,
      area_id: l.area_id ? String(l.area_id) : l.area_other ? 'other' : '',
      area_other: l.area_other ?? '',
      location_detail: l.location_detail,
      distance_note: l.distance_note ?? '',
      additional_charges: l.additional_charges ?? '',
      utilities_included: l.utilities_included === null ? '' : l.utilities_included ? 'yes' : 'no',
      advance_note: l.advance_note ?? '',
    });
    const rts = [...l.room_types].sort((a, b) => a.sort_order - b.sort_order);
    setRooms(rts.length ? rts : [emptyRoom(0)]);
    setSelectedFacilities(l.facilities.map((x) => x.facility_id));
    setPhotos([...l.photos].sort((a, b) => a.sort_order - b.sort_order));
  };

  useEffect(() => {
    if (id) load(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const upd = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const updRoom = (i: number, patch: Partial<RoomType>) => setRooms((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  /** Per-step validation; returns the first problem. */
  const stepProblem = (s: number): string | null => {
    if (s === 0) {
      if (f.title.trim().length < 5) return 'Give the listing a title of at least 5 characters.';
      if (f.description.trim().length < 20) return 'Add a description of at least 20 characters.';
    }
    if (s === 1) {
      if (!f.area_id) return 'Choose the area.';
      if (f.area_id === 'other' && !f.area_other.trim()) return 'Type the name of the area.';
      if (f.location_detail.trim().length < 3) return 'Describe the location (e.g. landmark or street).';
    }
    if (s === 2) {
      if (!rooms.length) return 'Add at least one room option.';
      for (const [i, r] of rooms.entries()) {
        if (r.label.trim().length < 2) return `Room option ${i + 1}: add a name, e.g. "2 in a room".`;
        if (!(Number(r.price_ghs) > 0)) return `Room option ${i + 1}: enter the price in GH₵.`;
        if (r.payment_period === 'other' && !r.period_note?.trim()) return `Room option ${i + 1}: describe what period the price covers.`;
      }
    }
    return null;
  };
  const firstProblem = (): { step: number; msg: string } | null => {
    for (let s = 0; s < 3; s++) {
      const msg = stepProblem(s);
      if (msg) return { step: s, msg };
    }
    return null;
  };

  /** Soft check for likely typos, e.g. GH₵45 per academic year. */
  const suspiciousPrice = (): string | null => {
    const low = rooms.find(
      (r) =>
        (r.payment_period === 'academic_year' && Number(r.price_ghs) < 300) ||
        (r.payment_period === 'semester' && Number(r.price_ghs) < 150) ||
        (r.payment_period === 'month' && Number(r.price_ghs) < 30),
    );
    return low ? `"${low.label}" is priced at only GH₵${low.price_ghs}. Is that correct?` : null;
  };

  const dirty = useMemo(() => {
    if (isNew || !original) return true;
    const o = original;
    const same =
      f.title.trim() === o.title &&
      f.accommodation_type === o.accommodation_type &&
      f.description.trim() === o.description &&
      (f.area_id === 'other' ? null : f.area_id ? Number(f.area_id) : null) === o.area_id &&
      (f.area_id === 'other' ? f.area_other.trim() : null) === (o.area_other ?? null) &&
      f.location_detail.trim() === o.location_detail &&
      (f.distance_note.trim() || null) === o.distance_note &&
      (f.additional_charges.trim() || null) === o.additional_charges &&
      (f.utilities_included === '' ? null : f.utilities_included === 'yes') === o.utilities_included &&
      (f.advance_note.trim() || null) === o.advance_note;
    const roomsSame =
      rooms.length === o.room_types.length &&
      rooms.every((r, i) => {
        const before = o.room_types.find((x) => x.id === r.id);
        return before && roomSig({ ...r, sort_order: i }) === roomSig(before);
      });
    const facSame =
      selectedFacilities.length === o.facilities.length && o.facilities.every((x) => selectedFacilities.includes(x.facility_id));
    return !(same && roomsSame && facSame);
  }, [f, rooms, selectedFacilities, original, isNew]);

  /** Saves everything except photos. Returns the listing id. */
  const persist = async (): Promise<string> => {
    const row = {
      title: f.title.trim(),
      accommodation_type: f.accommodation_type,
      description: f.description.trim(),
      area_id: f.area_id && f.area_id !== 'other' ? Number(f.area_id) : null,
      area_other: f.area_id === 'other' ? f.area_other.trim() : null,
      location_detail: f.location_detail.trim(),
      distance_note: f.distance_note.trim() || null,
      additional_charges: f.additional_charges.trim() || null,
      utilities_included: f.utilities_included === '' ? null : f.utilities_included === 'yes',
      advance_note: f.advance_note.trim() || null,
    };

    let listingId = id;
    if (isNew) {
      const { data, error } = await supabase.from('listings').insert({ ...row, provider_id: session!.user.id }).select('id').single();
      if (error) throw error;
      listingId = data.id as string;
    } else {
      const o = original!;
      const changed = (Object.keys(row) as (keyof typeof row)[]).some((k) => row[k] !== o[k]);
      if (changed) {
        const { error } = await supabase.from('listings').update(row).eq('id', listingId!);
        if (error) throw error;
      }
    }

    // Room options: update in place by id so photos stay linked to their room.
    const before = new Map((original?.room_types ?? []).map((r) => [r.id!, r]));
    const keep = new Set<string>();
    for (const [i, r] of rooms.entries()) {
      const clean = {
        label: r.label.trim(),
        occupants: Number(r.occupants) || 1,
        price_ghs: Number(r.price_ghs),
        payment_period: r.payment_period,
        period_note: r.period_note?.trim() || null,
        available_beds: r.available_beds === null || (r.available_beds as unknown) === '' ? null : Number(r.available_beds),
        sort_order: i,
      };
      const prev = r.id ? before.get(r.id) : undefined;
      if (prev) {
        keep.add(prev.id!);
        if (roomSig(clean as RoomType) !== roomSig(prev)) {
          const { error } = await supabase.from('listing_room_types').update(clean).eq('id', prev.id!);
          if (error) throw error;
        }
      } else {
        const { error } = await supabase.from('listing_room_types').insert({ ...clean, listing_id: listingId! });
        if (error) throw error;
      }
    }
    const removed = [...before.keys()].filter((rid) => !keep.has(rid));
    if (removed.length) {
      const { error } = await supabase.from('listing_room_types').delete().in('id', removed);
      if (error) throw error;
    }

    // Facilities: diff
    const fb = new Set(original?.facilities.map((x) => x.facility_id) ?? []);
    const fa = new Set(selectedFacilities);
    const toAdd = [...fa].filter((x) => !fb.has(x));
    const toRemove = [...fb].filter((x) => !fa.has(x));
    if (toAdd.length) {
      const { error } = await supabase.from('listing_facilities').insert(toAdd.map((facility_id) => ({ listing_id: listingId!, facility_id })));
      if (error) throw error;
    }
    if (toRemove.length) {
      const { error } = await supabase.from('listing_facilities').delete().eq('listing_id', listingId!).in('facility_id', toRemove);
      if (error) throw error;
    }
    return listingId!;
  };

  /** Save (if needed) and move to a step. */
  const saveAndGo = async (target: number | 'exit') => {
    setError(null);
    const p = firstProblem();
    if (p) {
      setError(p.msg);
      if (p.step !== step) goStep(p.step);
      return;
    }
    if (dirty) {
      const odd = suspiciousPrice();
      if (odd && !confirm(odd)) return goStep(2);
    }
    setBusy(true);
    try {
      if (dirty) {
        const listingId = await persist();
        if (isNew) {
          toast('Draft saved');
          navigate(target === 'exit' ? '/provider' : `/provider/listings/${listingId}?step=${target}`, { replace: true });
          return;
        }
        await load(listingId);
        toast('Saved');
      }
      if (target === 'exit') navigate('/provider');
      else goStep(target);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    const problem = stepProblem(step);
    if (problem) return setError(problem);
    // Photos need a saved listing: save the draft when entering the photo step.
    if (step + 1 >= PHOTO_STEP && (isNew || dirty)) return saveAndGo(step + 1);
    goStep(step + 1);
  };

  const submit = async () => {
    setError(null);
    const p = firstProblem();
    if (p) {
      setError(p.msg);
      return goStep(p.step);
    }
    if (!photos.length) return setError('Add at least one photo before submitting (5 or more recommended).');
    if (!confirmed) return setError('Please tick the confirmation box.');
    setBusy(true);
    try {
      if (dirty) await persist();
      const { error } = await supabase.from('listings').update({ moderation_status: 'pending_review' }).eq('id', id!);
      if (error) throw error;
      toast('Submitted for review. We usually review within a day.');
      navigate('/provider', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;
  if (!isNew && !original)
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Alert kind="error">{error ?? 'Listing not found'}</Alert>
      </div>
    );

  const live = original && ['published', 'paused'].includes(original.moderation_status);
  const canSubmit = !!original && !['pending_review', 'published', 'paused', 'suspended', 'removed'].includes(original.moderation_status);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/provider" className="text-sm font-medium text-brand-800">
        ← My listings
      </Link>
      <PageTitle
        title={isNew ? 'List your place' : original!.title}
        subtitle={original ? <>Status: <StatusBadge status={original.moderation_status} /></> : 'Free listing · takes about 5 minutes'}
      />

      {live && (
        <div className="mb-4">
          <Alert kind="warn">
            This listing is live. Changing details, room options, prices or adding/removing photos sends it back for review, and it is
            hidden from students until approved. To just confirm availability, use the dashboard.
          </Alert>
        </div>
      )}
      {original?.moderation_note && original.moderation_status === 'changes_requested' && (
        <div className="mb-4">
          <Alert kind="warn">
            <strong>Requested changes:</strong> {original.moderation_note}
          </Alert>
        </div>
      )}

      <Stepper step={step} onStep={(s) => (s > step ? saveAndGo(s) : goStep(s))} />

      <div className="mt-6 space-y-6">
        {step === 0 && (
          <Section title="Basic details" hint="A clear title and honest description get more enquiries.">
            <div>
              <label className="label">Title</label>
              <input className="input" maxLength={100} value={f.title} onChange={(e) => upd('title', e.target.value)} placeholder="e.g. Sunrise Hostel, 5 mins from the Science block" />
            </div>
            <div>
              <label className="label">Type of accommodation</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(TYPE_LABELS).map(([k, v]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => upd('accommodation_type', k as AccommodationType)}
                    className={`rounded-xl border px-3 py-3 text-sm font-medium ${f.accommodation_type === k ? 'border-brand-700 bg-brand-50 text-brand-900' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Description</label>
              <textarea className="input" rows={6} maxLength={4000} value={f.description} onChange={(e) => upd('description', e.target.value)} placeholder="Describe the rooms, the building, rules (visitors, curfew), security, and what makes it good for students." />
              <p className="mt-1 text-right text-xs text-stone-500">{f.description.length}/4000</p>
            </div>
          </Section>
        )}

        {step === 1 && (
          <Section title="Location" hint="Enough for students to find the area. You don't need to give an exact address.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Area</label>
                <select className="input" value={f.area_id} onChange={(e) => upd('area_id', e.target.value)}>
                  <option value="">Choose…</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                  <option value="other">Other (type it)</option>
                </select>
              </div>
              {f.area_id === 'other' && (
                <div>
                  <label className="label">Area name</label>
                  <input className="input" maxLength={80} value={f.area_other} onChange={(e) => upd('area_other', e.target.value)} />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="label">Landmark / directions</label>
                <input className="input" maxLength={300} value={f.location_detail} onChange={(e) => upd('location_detail', e.target.value)} placeholder="e.g. Behind Amamoma market, opposite the blue church" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Distance from campus (your estimate, optional)</label>
                <input className="input" maxLength={120} value={f.distance_note} onChange={(e) => upd('distance_note', e.target.value)} placeholder="e.g. About 10 minutes' walk to the Science block" />
              </div>
            </div>
          </Section>
        )}

        {step === 2 && (
          <Section title="Room options & prices" hint="One row per room type. Prices are per person, for the period you choose.">
            {rooms.map((r, i) => (
              <div key={r.id ?? `new-${i}`} className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/50 p-3 sm:grid-cols-6">
                <div className="sm:col-span-2">
                  <label className="label">Room name</label>
                  <input
                    className="input"
                    maxLength={60}
                    value={r.label}
                    onChange={(e) => {
                      // "2 in a room", "4-in-1" -> fill people per room automatically
                      const m = e.target.value.match(/(\d{1,2})\s*-?\s*in\b/i);
                      updRoom(i, m ? { label: e.target.value, occupants: Math.min(12, Number(m[1])) } : { label: e.target.value });
                    }}
                    placeholder="e.g. 2 in a room"
                  />
                </div>
                <div>
                  <label className="label">People/room</label>
                  <input className="input" type="number" min={1} max={12} value={r.occupants} onChange={(e) => updRoom(i, { occupants: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="label">Price (GH₵)</label>
                  <input className="input" type="number" min={1} step="0.01" value={r.price_ghs || ''} onChange={(e) => updRoom(i, { price_ghs: Number(e.target.value) })} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Price covers</label>
                  <select className="input" value={r.payment_period} onChange={(e) => updRoom(i, { payment_period: e.target.value as PaymentPeriod })}>
                    {Object.entries(PERIOD_OPTIONS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                {r.payment_period === 'other' && (
                  <div className="sm:col-span-3">
                    <label className="label">Describe the period</label>
                    <input className="input" maxLength={120} value={r.period_note ?? ''} onChange={(e) => updRoom(i, { period_note: e.target.value })} placeholder="e.g. per 6 months" />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="label">Beds free now (optional)</label>
                  <input className="input" type="number" min={0} value={r.available_beds ?? ''} onChange={(e) => updRoom(i, { available_beds: e.target.value === '' ? null : Number(e.target.value) })} />
                </div>
                <div className="flex items-end">
                  {rooms.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-sm text-red-700 hover:bg-red-50"
                      onClick={() => {
                        if (r.id && photos.some((p) => p.room_type_id === r.id) && !confirm('Photos linked to this room will stay but lose the link. Remove it?')) return;
                        setRooms((rs) => rs.filter((_, j) => j !== i));
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRooms((rs) => [...rs, emptyRoom(rs.length)])}>
              + Add another room option
            </button>

            <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
              <div>
                <label className="label">Are utilities included in the price?</label>
                <select className="input" value={f.utilities_included} onChange={(e) => upd('utilities_included', e.target.value as FormState['utilities_included'])}>
                  <option value="">Not stated</option>
                  <option value="yes">Yes, included</option>
                  <option value="no">No, paid separately</option>
                </select>
              </div>
              <div>
                <label className="label">Advance payment you ask for</label>
                <input className="input" maxLength={200} value={f.advance_note} onChange={(e) => upd('advance_note', e.target.value)} placeholder="e.g. One semester in advance" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Other compulsory charges</label>
                <textarea className="input" rows={2} maxLength={600} value={f.additional_charges} onChange={(e) => upd('additional_charges', e.target.value)} placeholder="e.g. Electricity is prepaid; GH₵100 maintenance fee per year. Write 'None' if there are none." />
              </div>
            </div>
          </Section>
        )}

        {step === 3 && (
          <Section title="Facilities" hint="Tick only what students actually get.">
            <div className="grid gap-2 sm:grid-cols-3">
              {facilities.map((fac) => {
                const on = selectedFacilities.includes(fac.id);
                return (
                  <label key={fac.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? 'border-brand-700 bg-brand-50' : 'border-stone-200 bg-white'}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => setSelectedFacilities((s) => (e.target.checked ? [...s, fac.id] : s.filter((x) => x !== fac.id)))}
                    />
                    {fac.name}
                  </label>
                );
              })}
            </div>
          </Section>
        )}

        {step === PHOTO_STEP && id && session && (
          <PhotoManager listingId={id} userId={session.user.id} photos={photos} setPhotos={setPhotos} rooms={original?.room_types ?? []} onError={setError} />
        )}

        {step === 5 && original && (
          <Section title="Review & submit" hint="Check everything once more. Our team reviews every listing before students see it.">
            <ReviewRow label="Title" step={0} onEdit={goStep}>
              {f.title}
            </ReviewRow>
            <ReviewRow label="Type" step={0} onEdit={goStep}>
              {TYPE_LABELS[f.accommodation_type]}
            </ReviewRow>
            <ReviewRow label="Location" step={1} onEdit={goStep}>
              {f.area_id === 'other' ? f.area_other : areas.find((a) => String(a.id) === f.area_id)?.name} · {f.location_detail}
            </ReviewRow>
            <ReviewRow label="Rooms" step={2} onEdit={goStep}>
              <ul>
                {rooms.map((r, i) => (
                  <li key={i}>
                    {r.label}: {formatPrice(r)}
                  </li>
                ))}
              </ul>
            </ReviewRow>
            <ReviewRow label="Facilities" step={3} onEdit={goStep}>
              {selectedFacilities.length ? facilities.filter((x) => selectedFacilities.includes(x.id)).map((x) => x.name).join(', ') : 'None selected'}
            </ReviewRow>
            <ReviewRow label="Photos" step={PHOTO_STEP} onEdit={goStep}>
              <div className="flex gap-1 overflow-x-auto">
                {photos.slice(0, 8).map((p) => (
                  <img key={p.id} src={photoUrl(p, 160)} alt="" className="h-12 w-16 shrink-0 rounded object-cover" />
                ))}
                {!photos.length && <span className="text-red-700">No photos yet</span>}
              </div>
            </ReviewRow>
            {canSubmit && (
              <label className="flex items-start gap-2 rounded-lg bg-stone-50 p-3 text-sm">
                <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                I confirm this information is accurate, the prices include all compulsory charges stated, and I have permission to use these photos.
              </label>
            )}
            {original.moderation_status === 'pending_review' && <Alert kind="info">This listing is waiting for review. You'll see the result on your dashboard.</Alert>}
          </Section>
        )}

        {error && <Alert kind="error">{error}</Alert>}

        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-2 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
          {step > 0 && (
            <button className="btn btn-secondary" disabled={busy} onClick={() => goStep(step - 1)}>
              Back
            </button>
          )}
          {!isNew && dirty && step !== PHOTO_STEP && (
            <button className="btn btn-secondary" disabled={busy} onClick={() => saveAndGo(step)}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          )}
          <div className="ml-auto flex gap-2">
            {step < STEPS.length - 1 ? (
              <button className="btn btn-primary" disabled={busy} onClick={next}>
                {busy ? 'Saving…' : step + 1 === PHOTO_STEP && isNew ? 'Save draft & add photos →' : 'Next →'}
              </button>
            ) : canSubmit ? (
              <button className="btn btn-primary" disabled={busy} onClick={submit}>
                {busy ? 'Submitting…' : 'Submit for review'}
              </button>
            ) : (
              <button className="btn btn-primary" disabled={busy} onClick={() => saveAndGo('exit')}>
                {dirty ? 'Save & finish' : 'Done'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stepper({ step, onStep }: { step: number; onStep: (s: number) => void }) {
  return (
    <ol className="flex gap-1 overflow-x-auto pb-1">
      {STEPS.map((s, i) => (
        <li key={s} className="min-w-0 flex-1">
          <button onClick={() => onStep(i)} className="w-full text-left" aria-current={i === step ? 'step' : undefined}>
            <span className={`block h-1.5 rounded-full ${i <= step ? 'bg-brand-700' : 'bg-stone-200'}`} />
            <span className={`mt-1.5 block truncate text-xs ${i === step ? 'font-semibold text-brand-900' : 'text-stone-500'}`}>
              <span className="hidden sm:inline">{i + 1}. </span>
              {s}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-stone-600">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function ReviewRow({ label, step, onEdit, children }: { label: string; step: number; onEdit: (s: number) => void; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-stone-100 pb-3 text-sm last:border-0">
      <span className="w-24 shrink-0 text-stone-500">{label}</span>
      <div className="min-w-0 flex-1 text-stone-800">{children}</div>
      <button className="text-xs font-medium text-brand-800 underline" onClick={() => onEdit(step)}>
        Edit
      </button>
    </div>
  );
}

const PHOTO_GOALS: { category: PhotoCategory; min: number; text: string }[] = [
  { category: 'building', min: 1, text: 'the building from outside' },
  { category: 'room', min: 2, text: 'inside the rooms' },
  { category: 'washroom', min: 1, text: 'the washroom' },
];

function PhotoManager({
  listingId,
  userId,
  photos,
  setPhotos,
  rooms,
  onError,
}: {
  listingId: string;
  userId: string;
  photos: ListingPhoto[];
  setPhotos: React.Dispatch<React.SetStateAction<ListingPhoto[]>>;
  rooms: RoomType[];
  onError: (e: string | null) => void;
}) {
  const [category, setCategory] = useState<PhotoCategory>('building');
  const [roomTypeId, setRoomTypeId] = useState<string>('');
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [cloudinary, setCloudinary] = useState<boolean | null>(null);
  useEffect(() => {
    mediaConfig().then((c) => setCloudinary(c.cloudinary));
  }, []);

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    onError(null);
    const space = MAX_PHOTOS - photos.length;
    if (files.length > space) onError(`You can add up to ${MAX_PHOTOS} photos.`);
    const batch = files.slice(0, space);
    let order = photos.length ? Math.max(...photos.map((p) => p.sort_order)) + 1 : 0;
    setUploading({ done: 0, total: batch.length });
    for (const file of batch) {
      try {
        const p = await uploadListingPhoto({
          listingId,
          userId,
          file,
          category,
          roomTypeId: category === 'room' && roomTypeId ? roomTypeId : null,
          sortOrder: order++,
        });
        setPhotos((ps) => [...ps, p]);
      } catch (err) {
        onError(`${file.name}: ${errorMessage(err)}`);
      } finally {
        setUploading((u) => (u ? { ...u, done: u.done + 1 } : u));
      }
    }
    setUploading(null);
  };

  const patch = async (p: ListingPhoto, change: Partial<Pick<ListingPhoto, 'category' | 'room_type_id' | 'caption'>>) => {
    setPhotos((ps) => ps.map((x) => (x.id === p.id ? { ...x, ...change } : x)));
    const { error } = await supabase.from('listing_photos').update(change).eq('id', p.id);
    if (error) onError(errorMessage(error));
  };

  const remove = async (p: ListingPhoto) => {
    if (!confirm('Remove this photo?')) return;
    try {
      await deleteListingPhoto(p);
      setPhotos((ps) => ps.filter((x) => x.id !== p.id));
      toast('Photo removed');
    } catch (err) {
      onError(errorMessage(err));
    }
  };

  const reorder = async (next: ListingPhoto[]) => {
    const renumbered = next.map((p, i) => ({ ...p, sort_order: i }));
    const changed = renumbered.filter((p) => photos.find((x) => x.id === p.id)?.sort_order !== p.sort_order);
    setPhotos(renumbered);
    await Promise.all(changed.map((p) => supabase.from('listing_photos').update({ sort_order: p.sort_order }).eq('id', p.id)));
  };
  const move = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[index], next[j]] = [next[j], next[index]];
    return reorder(next);
  };
  const makeCover = (index: number) => reorder([photos[index], ...photos.filter((_, i) => i !== index)]);

  const roomsWithId = rooms.filter((r) => r.id);

  return (
    <Section title="Photos" hint="Real, recent photos are the first thing students look at. The first photo is the cover.">
      <div className="grid gap-2 sm:grid-cols-3">
        {PHOTO_GOALS.map((g) => {
          const n = photos.filter((p) => p.category === g.category).length;
          const ok = n >= g.min;
          return (
            <div key={g.category} className={`rounded-lg border px-3 py-2 text-sm ${ok ? 'border-brand-200 bg-brand-50 text-brand-900' : 'border-stone-200 bg-white text-stone-600'}`}>
              {ok ? '✓' : '○'} {g.min}+ of {g.text} <span className="text-xs">({n})</span>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 p-4">
        <p className="text-sm font-medium">1. What are you uploading?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${category === c ? 'border-brand-800 bg-brand-800 text-white' : 'border-stone-300 bg-white text-stone-700'}`}
            >
              {PHOTO_CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
        {category === 'room' && roomsWithId.length > 1 && (
          <div className="mt-3 max-w-xs">
            <label className="label">Which room option? (optional)</label>
            <select className="input" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
              <option value="">Any / general</option>
              {roomsWithId.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="mt-4 text-sm font-medium">2. Choose photos</p>
        {photos.length < MAX_PHOTOS ? (
          <label className={`btn btn-primary mt-2 cursor-pointer ${uploading ? 'pointer-events-none opacity-60' : ''}`}>
            {uploading ? `Uploading ${Math.min(uploading.done + 1, uploading.total)} of ${uploading.total}…` : `+ Add ${PHOTO_CATEGORY_LABELS[category].toLowerCase()} photos`}
            <input type="file" accept="image/*" multiple className="hidden" onChange={onFiles} disabled={!!uploading} />
          </label>
        ) : (
          <p className="mt-2 text-sm text-stone-600">You've reached the {MAX_PHOTOS}-photo limit.</p>
        )}
        <p className="mt-2 text-xs text-stone-500">
          Photos are resized automatically to save data{cloudinary ? ' and served through our image CDN' : ''}. You can select several at once.
        </p>
      </div>

      {photos.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((p, i) => (
            <div key={p.id} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
              <div className="relative">
                <img src={photoUrl(p, 500)} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
                {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-brand-800 px-2 py-0.5 text-xs font-semibold text-white">Cover</span>}
              </div>
              <div className="space-y-2 p-2">
                <select
                  className="input py-1.5 text-sm"
                  aria-label="Photo category"
                  value={p.category}
                  onChange={(e) => patch(p, { category: e.target.value as PhotoCategory, room_type_id: e.target.value === 'room' ? p.room_type_id : null })}
                >
                  {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {PHOTO_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
                {p.category === 'room' && roomsWithId.length > 0 && (
                  <select className="input py-1.5 text-sm" aria-label="Room option" value={p.room_type_id ?? ''} onChange={(e) => patch(p, { room_type_id: e.target.value || null })}>
                    <option value="">Room option: any</option>
                    {roomsWithId.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex items-center justify-between text-xs">
                  <span className="flex gap-1">
                    <button type="button" aria-label="Move earlier" onClick={() => move(i, -1)} disabled={i === 0} className="rounded px-2 py-1 hover:bg-stone-100 disabled:opacity-30">
                      ◀
                    </button>
                    <button type="button" aria-label="Move later" onClick={() => move(i, 1)} disabled={i === photos.length - 1} className="rounded px-2 py-1 hover:bg-stone-100 disabled:opacity-30">
                      ▶
                    </button>
                    {i > 0 && (
                      <button type="button" onClick={() => makeCover(i)} className="rounded px-2 py-1 text-brand-800 hover:bg-brand-50">
                        Make cover
                      </button>
                    )}
                  </span>
                  <button type="button" onClick={() => remove(p)} className="rounded px-2 py-1 text-red-700 hover:bg-red-50">
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
