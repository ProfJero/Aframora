import { useEffect, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, PageTitle, Spinner, StatusBadge } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { PERIOD_OPTIONS, TYPE_LABELS } from '../../lib/format';
import { compressImage } from '../../lib/image';
import { PHOTO_BUCKET, errorMessage, photoUrl, supabase } from '../../lib/supabase';
import {
  LISTING_SELECT,
  type AccommodationType,
  type ListingFull,
  type ListingPhoto,
  type PaymentPeriod,
  type RoomType,
} from '../../lib/types';
import { useLookups } from '../../lib/useLookups';

const MAX_PHOTOS = 12;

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

function roomsKey(rooms: RoomType[]) {
  return JSON.stringify(
    rooms.map((r) => [r.label, r.occupants, Number(r.price_ghs), r.payment_period, r.period_note, r.available_beds]),
  );
}

export default function ListingEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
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
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('listings')
      .select(LISTING_SELECT)
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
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
      });
  }, [id]);

  const upd = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const updRoom = (i: number, patch: Partial<RoomType>) =>
    setRooms((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const validate = (): string | null => {
    if (f.title.trim().length < 5) return 'Give the listing a title of at least 5 characters.';
    if (f.description.trim().length < 20) return 'Add a description of at least 20 characters.';
    if (!f.area_id) return 'Choose the area.';
    if (f.area_id === 'other' && !f.area_other.trim()) return 'Type the name of the area.';
    if (f.location_detail.trim().length < 3) return 'Describe the location (e.g. landmark or street).';
    if (!rooms.length) return 'Add at least one room option.';
    for (const [i, r] of rooms.entries()) {
      if (r.label.trim().length < 2) return `Room option ${i + 1}: add a name, e.g. "2 in a room".`;
      if (!(Number(r.price_ghs) > 0)) return `Room option ${i + 1}: enter the price in GH₵.`;
      if (r.payment_period === 'other' && !r.period_note?.trim())
        return `Room option ${i + 1}: describe what period the price covers.`;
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

  const validateSubmit = (submit: boolean): string | null => {
    if (submit) {
      if (!photos.length) return 'Add at least one photo before submitting (3 or more recommended).';
      if (!confirmed) return 'Please confirm the information and photos are accurate.';
    }
    return null;
  };

  const save = async (submit: boolean) => {
    setError(null);
    setNotice(null);
    const problem = validate() ?? validateSubmit(submit);
    if (problem) return setError(problem);
    const odd = suspiciousPrice();
    if (odd && !confirm(odd)) return;
    setBusy(true);
    try {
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
        const { data, error } = await supabase
          .from('listings')
          .insert({ ...row, provider_id: session!.user.id })
          .select('id')
          .single();
        if (error) throw error;
        listingId = data.id as string;
      } else {
        const { error } = await supabase.from('listings').update(row).eq('id', listingId!);
        if (error) throw error;
      }

      // Room options: replace only when something changed (changes on a live listing trigger review).
      const cleanRooms = rooms.map((r, i) => ({
        listing_id: listingId!,
        label: r.label.trim(),
        occupants: Number(r.occupants) || 1,
        price_ghs: Number(r.price_ghs),
        payment_period: r.payment_period,
        period_note: r.payment_period === 'other' ? r.period_note?.trim() || null : r.period_note?.trim() || null,
        available_beds: r.available_beds === null || (r.available_beds as unknown) === '' ? null : Number(r.available_beds),
        sort_order: i,
      }));
      if (isNew || roomsKey(cleanRooms as RoomType[]) !== roomsKey(original?.room_types ?? [])) {
        if (!isNew) {
          const { error } = await supabase.from('listing_room_types').delete().eq('listing_id', listingId!);
          if (error) throw error;
        }
        const { error } = await supabase.from('listing_room_types').insert(cleanRooms);
        if (error) throw error;
      }

      // Facilities: diff
      const before = new Set(original?.facilities.map((x) => x.facility_id) ?? []);
      const after = new Set(selectedFacilities);
      const toAdd = [...after].filter((x) => !before.has(x));
      const toRemove = [...before].filter((x) => !after.has(x));
      if (toAdd.length) {
        const { error } = await supabase
          .from('listing_facilities')
          .insert(toAdd.map((facility_id) => ({ listing_id: listingId!, facility_id })));
        if (error) throw error;
      }
      if (toRemove.length) {
        const { error } = await supabase
          .from('listing_facilities')
          .delete()
          .eq('listing_id', listingId!)
          .in('facility_id', toRemove);
        if (error) throw error;
      }

      if (submit) {
        const { error } = await supabase
          .from('listings')
          .update({ moderation_status: 'pending_review' })
          .eq('id', listingId!);
        if (error) throw error;
        navigate('/provider', { replace: true });
        return;
      }

      if (isNew) {
        navigate(`/provider/listings/${listingId}`, { replace: true });
        return;
      }
      // Reload to reflect any status change (e.g. sent back to review).
      const { data } = await supabase.from('listings').select(LISTING_SELECT).eq('id', listingId!).single();
      setOriginal(data as unknown as ListingFull);
      setNotice('Saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!id || !session) return;
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) setError(`You can add up to ${MAX_PHOTOS} photos.`);
    let order = photos.length ? Math.max(...photos.map((p) => p.sort_order)) + 1 : 0;
    for (const file of files.slice(0, room)) {
      setUploading((n) => n + 1);
      try {
        const blob = await compressImage(file);
        const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${session.user.id}/${id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type });
        if (up.error) throw up.error;
        const { data, error } = await supabase
          .from('listing_photos')
          .insert({ listing_id: id, storage_path: path, sort_order: order++ })
          .select('*')
          .single();
        if (error) {
          await supabase.storage.from(PHOTO_BUCKET).remove([path]);
          throw error;
        }
        setPhotos((ps) => [...ps, data as ListingPhoto]);
      } catch (err) {
        setError(`${file.name}: ${errorMessage(err)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const removePhoto = async (p: ListingPhoto) => {
    if (!confirm('Remove this photo?')) return;
    const { error } = await supabase.from('listing_photos').delete().eq('id', p.id);
    if (error) return setError(errorMessage(error));
    await supabase.storage.from(PHOTO_BUCKET).remove([p.storage_path]);
    setPhotos((ps) => ps.filter((x) => x.id !== p.id));
  };

  const movePhoto = async (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[index], next[j]] = [next[j], next[index]];
    const renumbered = next.map((p, i) => ({ ...p, sort_order: i }));
    setPhotos(renumbered);
    await Promise.all(
      renumbered.map((p) => supabase.from('listing_photos').update({ sort_order: p.sort_order }).eq('id', p.id)),
    );
  };

  if (loading) return <Spinner />;
  if (!isNew && !original) return <div className="mx-auto max-w-3xl px-4 py-8"><Alert kind="error">{error ?? 'Listing not found'}</Alert></div>;

  const live = original && ['published', 'paused'].includes(original.moderation_status);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/provider" className="text-sm font-medium text-brand-800">← My listings</Link>
      <PageTitle
        title={isNew ? 'New listing' : 'Edit listing'}
        subtitle={original ? <>Status: <StatusBadge status={original.moderation_status} /></> : 'Free basic listing'}
      />

      {live && (
        <div className="mb-4">
          <Alert kind="warn">
            This listing is live. Changing the details, room options, prices or photos sends it back for review, and it
            is hidden from students until approved. To just confirm availability, use the dashboard.
          </Alert>
        </div>
      )}
      {original?.moderation_note && original.moderation_status === 'changes_requested' && (
        <div className="mb-4"><Alert kind="warn"><strong>Requested changes:</strong> {original.moderation_note}</Alert></div>
      )}

      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Basic details</h2>
          <div>
            <label className="label">Title</label>
            <input className="input" maxLength={100} value={f.title} onChange={(e) => upd('title', e.target.value)} placeholder="e.g. Sunrise Hostel — 5 mins from UCC Science" />
          </div>
          <div>
            <label className="label">Type of accommodation</label>
            <select className="input" value={f.accommodation_type} onChange={(e) => upd('accommodation_type', e.target.value as AccommodationType)}>
              {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input" rows={5} maxLength={4000} value={f.description} onChange={(e) => upd('description', e.target.value)} placeholder="Describe the rooms, the building, rules, and what makes it a good place for students. No misleading claims." />
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Location</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Area</label>
              <select className="input" value={f.area_id} onChange={(e) => upd('area_id', e.target.value)}>
                <option value="">Choose…</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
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
              <p className="mt-1 text-xs text-stone-500">Enough to find the area. You don't need to give an exact address.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Distance from campus (your estimate, optional)</label>
              <input className="input" maxLength={120} value={f.distance_note} onChange={(e) => upd('distance_note', e.target.value)} placeholder="e.g. About 10 minutes' walk to the Science block" />
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Room options & prices</h2>
            <p className="text-sm text-stone-600">Add one row per room type. Prices are per person, for the period you choose.</p>
          </div>
          {rooms.map((r, i) => (
            <div key={i} className="grid gap-3 rounded-lg border border-stone-200 p-3 sm:grid-cols-6">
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
                  {Object.entries(PERIOD_OPTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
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
                  <button type="button" className="btn btn-sm text-red-700 hover:bg-red-50" onClick={() => setRooms((rs) => rs.filter((_, j) => j !== i))}>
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
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Facilities</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {facilities.map((fac) => (
              <label key={fac.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedFacilities.includes(fac.id)}
                  onChange={(e) =>
                    setSelectedFacilities((s) => (e.target.checked ? [...s, fac.id] : s.filter((x) => x !== fac.id)))
                  }
                />
                {fac.name}
              </label>
            ))}
          </div>
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Photos</h2>
          {isNew ? (
            <p className="text-sm text-stone-600">Save the listing as a draft first, then add photos.</p>
          ) : (
            <>
              <p className="text-sm text-stone-600">
                Add at least 3 clear, recent photos of the actual rooms, washroom and building. The first photo is the
                cover. Photos are resized automatically to save data.
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {photos.map((p, i) => (
                  <div key={p.id} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
                    <img src={photoUrl(p.storage_path)} alt="" className="aspect-[4/3] w-full object-cover" />
                    <div className="flex items-center justify-between px-2 py-1 text-xs">
                      <span>{i === 0 ? 'Cover' : `#${i + 1}`}</span>
                      <span className="flex gap-1">
                        <button type="button" aria-label="Move left" onClick={() => movePhoto(i, -1)} disabled={i === 0} className="px-1 disabled:opacity-30">◀</button>
                        <button type="button" aria-label="Move right" onClick={() => movePhoto(i, 1)} disabled={i === photos.length - 1} className="px-1 disabled:opacity-30">▶</button>
                        <button type="button" aria-label="Remove" onClick={() => removePhoto(p)} className="px-1 text-red-700">✕</button>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {photos.length < MAX_PHOTOS && (
                <label className="btn btn-secondary btn-sm cursor-pointer">
                  {uploading ? `Uploading ${uploading}…` : '+ Add photos'}
                  <input type="file" accept="image/*" multiple className="hidden" onChange={onFiles} disabled={uploading > 0} />
                </label>
              )}
            </>
          )}
        </section>

        {!isNew && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            I confirm this information is accurate, the prices include all compulsory charges stated above, and I have
            permission to use these photos.
          </label>
        )}

        {error && <Alert kind="error">{error}</Alert>}
        {notice && <Alert kind="success">{notice}</Alert>}

        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary" disabled={busy || uploading > 0} onClick={() => save(false)}>
            {busy ? 'Saving…' : isNew ? 'Save draft & add photos' : 'Save changes'}
          </button>
          {!isNew && original && original.moderation_status !== 'pending_review' && (
            <button className="btn btn-primary" disabled={busy || uploading > 0} onClick={() => save(true)}>
              Save & submit for review
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
