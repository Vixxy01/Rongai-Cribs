import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const PASS_STORAGE_KEY = 'rongai_cribs_tenant_pass_v1';
const ADMIN_UNLOCK_KEY = 'rongai_cribs_admin_unlocked_v1';
const ROLE_STORAGE_KEY = 'rongai_cribs_user_role_v1';
const MY_LISTINGS_KEY = 'rongai_cribs_my_listings_v1';
const DEFAULT_CENTER = { lat: -1.3964, lng: 36.7595 };

const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '';
const ADMIN_PIN = import.meta.env.VITE_ADMIN_PIN || '';
const SUPPORT_WHATSAPP = '254790797973';

const LISTING_CATEGORIES = ['Rental', 'Airbnb', 'Land for Sale'];

const UNIT_TYPES = [
  'Single Room',
  'Bedsitter',
  'Studio',
  '1 Bedroom',
  '2 Bedroom',
  '3 Bedroom',
  '4 Bedroom+',
  'Plot / Land',
];

const METER_OPTIONS = [
  'Direct KPLC Token',
  'Sub-meter (Check rate)',
  'N/A (Land / Short-stay)',
];

const WATER_OPTIONS = [
  'Borehole 24/7',
  'County Water + Tank',
  'Borehole + Rationed',
  'Water Included in Rent',
  'N/A (Plot / Check on site)',
];

const RENT_OPTIONS = [
  { label: 'Any Budget', value: '' },
  { label: 'Under KSh 6,000', value: '6000' },
  { label: 'Under KSh 10,000', value: '10000' },
  { label: 'Under KSh 15,000', value: '15000' },
  { label: 'Under KSh 25,000', value: '25000' },
  { label: 'Under KSh 50,000', value: '50000' },
  { label: 'Under KSh 500,000', value: '500000' },
];

function calculateBundleAmount(category, unitsCount) {
  const count = Math.max(1, Number(unitsCount) || 1);
  if (category === 'Airbnb') {
    return { amount: count * 300, label: `Airbnb Listing (${count} ${count === 1 ? 'unit' : 'units'})` };
  }
  if (category === 'Land for Sale') {
    return { amount: 500, label: 'Land Listing Verification & Feature' };
  }
  if (count >= 10) return { amount: 1800, label: 'Multi-Unit Landlord Bundle (10+ units)' };
  if (count >= 3) return { amount: 1000, label: 'Multi-Unit Landlord Bundle (3–9 units)' };
  return { amount: 300, label: 'Single Unit Landlord Listing' };
}

const EMPTY_FORM = {
  name: '',
  area: '',
  category: 'Rental',
  type: 'Bedsitter',
  unitsLeft: '1',
  availability: 'Ready Jan 1',
  rent: '',
  meter: 'Direct KPLC Token',
  water: 'Borehole 24/7',
  phone: '',
  lat: String(DEFAULT_CENTER.lat),
  lng: String(DEFAULT_CENTER.lng),
  mapsUrl: '',
  photoFiles: [],
  videoFile: null,
  payNow: true,
};

const AMBIENT_CSS = `
  @keyframes rcAuroraShift {
    0% { transform: translate3d(-4%, -2%, 0) rotate(0deg) scale(1); }
    50% { transform: translate3d(4%, 3%, 0) rotate(4deg) scale(1.08); }
    100% { transform: translate3d(-4%, -2%, 0) rotate(0deg) scale(1); }
  }
  @keyframes rcGridSlide {
    0% { background-position: 0px 0px; }
    100% { background-position: 48px 48px; }
  }
  .rc-live-aurora {
    position: absolute;
    inset: -20%;
    background:
      radial-gradient(circle at 18% 22%, rgba(56, 189, 248, 0.34), transparent 42%),
      radial-gradient(circle at 82% 28%, rgba(16, 185, 129, 0.28), transparent 45%),
      radial-gradient(circle at 52% 85%, rgba(139, 92, 246, 0.3), transparent 48%);
    filter: blur(46px);
    animation: rcAuroraShift 14s ease-in-out infinite;
  }
  .rc-live-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(148, 163, 184, 0.08) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148, 163, 184, 0.08) 1px, transparent 1px);
    background-size: 48px 48px;
    animation: rcGridSlide 12s linear infinite;
  }
  .rc-card {
    transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
  }
  .rc-card:hover {
    transform: translateY(6px);
    border-color: rgba(56, 189, 248, 0.55) !important;
    box-shadow: 0 24px 54px rgba(2, 6, 23, 0.78) !important;
  }
  .rc-card img {
    transition: transform 0.35s ease;
  }
  .rc-card:hover img {
    transform: scale(1.04);
  }
`;

function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
        background: '#050814',
      }}
    >
      <div className="rc-live-aurora" />
      <div className="rc-live-grid" />
    </div>
  );
}

function parseCoordsFromInput(rawLat, rawLng, mapsUrl) {
  const latNum = Number(rawLat);
  const lngNum = Number(rawLng);
  if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
    return { lat: latNum, lng: lngNum };
  }
  if (mapsUrl) {
    const match = mapsUrl.match(/[@?&](?:q=|ll=)?(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (match) {
      return { lat: Number(match[1]), lng: Number(match[2]) };
    }
  }
  return null;
}

function getListingPhotos(item) {
  if (!item) return [];
  const arr = Array.isArray(item.photo_urls) ? item.photo_urls.filter(Boolean) : [];
  if (item.photo_url && !arr.includes(item.photo_url)) {
    return [item.photo_url, ...arr];
  }
  return arr;
}

function maskPhone(phone) {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 6) return '07XX ••• XXX';
  return `${digits.slice(0, 4)} ••• ${digits.slice(-3)}`;
}

function buildWhatsAppUrl(phone, textMessage) {
  let digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = `254${digits.slice(1)}`;
  } else if (digits.length === 9 && digits.startsWith('7')) {
    digits = `254${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(textMessage)}`;
}

async function uploadMedia(file, folder) {
  const ext = file.name.split('.').pop();
  const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  const { error } = await supabase.storage
    .from('listing-media')
    .upload(filePath, file, { cacheControl: '3600', upsert: false });

  if (error) throw error;

  const { data } = supabase.storage.from('listing-media').getPublicUrl(filePath);
  return data.publicUrl;
}

const inputStyle = {
  padding: '12px 14px',
  borderRadius: '12px',
  border: '1px solid rgba(148, 163, 184, 0.24)',
  background: 'rgba(7, 11, 22, 0.88)',
  color: '#f8fafc',
  fontSize: '14px',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};

const filterControlStyle = {
  padding: '10px 14px',
  borderRadius: '12px',
  border: '1px solid rgba(148, 163, 184, 0.22)',
  background: 'rgba(7, 11, 22, 0.86)',
  color: '#f8fafc',
  fontSize: '13px',
  fontWeight: 500,
  outline: 'none',
  cursor: 'pointer',
  minHeight: '42px',
  boxSizing: 'border-box',
};

export default function App() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [userRole, setUserRole] = useState(() => {
    try {
      return localStorage.getItem(ROLE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [myListingIds, setMyListingIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(MY_LISTINGS_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const [hasTenantPass, setHasTenantPass] = useState(() => {
    try {
      return localStorage.getItem(PASS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_UNLOCK_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [detailListingId, setDetailListingId] = useState(null);
  const [mediaTab, setMediaTab] = useState('photo');
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingListing, setEditingListing] = useState(null);
  const [existingPhotos, setExistingPhotos] = useState([]);
  const [gpsStatus, setGpsStatus] = useState('');
  const [coordError, setCoordError] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [meterFilter, setMeterFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [maxRent, setMaxRent] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [payModal, setPayModal] = useState(null);
  const [payerEmail, setPayerEmail] = useState('');
  const [payStatus, setPayStatus] = useState('');

  const [pinModal, setPinModal] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);

  const saveMyListingId = (id) => {
    const next = [...new Set([...myListingIds, id])];
    setMyListingIds(next);
    try {
      localStorage.setItem(MY_LISTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const canViewListing = (item) =>
    hasTenantPass ||
    isAdminUnlocked ||
    (userRole === 'landlord' && item && myListingIds.includes(item.id));

  const chooseRole = (role) => {
    setUserRole(role);
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, role);
    } catch {
      // Ignore
    }
    setShowForm(role === 'landlord');
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setTypeFilter('All');
    setMaxRent('');
    setMeterFilter('All');
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      categoryFilter !== 'All' ||
      typeFilter !== 'All' ||
      maxRent ||
      meterFilter !== 'All'
  );

  const fetchListings = async () => {
    setLoading(true);
    setErrorMsg('');
    const { data, error } = await supabase
      .from('listings')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setErrorMsg(`Could not load listings: ${error.message}`);
    } else {
      const rows = data || [];
      setListings(rows);

      const params = new URLSearchParams(window.location.search);
      const sharedId = params.get('house');
      if (sharedId) {
        const match = rows.find((item) => String(item.id) === String(sharedId) && item.landlord_paid);
        if (match) {
          setUserRole('tenant');
          setDetailListingId(match.id);
          setActivePhotoIndex(0);
          setMediaTab(getListingPhotos(match).length ? 'photo' : match.video_url ? 'video' : 'map');
        }
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchListings();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PASS_STORAGE_KEY, String(hasTenantPass));
    } catch {
      // Ignore
    }
  }, [hasTenantPass]);

  useEffect(() => {
    if (!detailListingId && !payModal && !pinModal) return;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (pinModal) setPinModal(null);
      else if (payModal) setPayModal(null);
      else setDetailListingId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailListingId, payModal, pinModal]);

  const visibleListings = listings.filter((item) => {
    const isMine = userRole === 'landlord' && myListingIds.includes(item.id);
    if (!isAdminUnlocked && !item.landlord_paid && !isMine) return false;

    const itemCategory = item.category || (item.type === 'Plot / Land' ? 'Land for Sale' : 'Rental');
    if (categoryFilter !== 'All' && itemCategory !== categoryFilter) return false;
    if (typeFilter !== 'All' && item.type !== typeFilter) return false;
    if (meterFilter === 'Direct' && !(item.meter || '').includes('Direct')) return false;
    if (meterFilter === 'Sub-meter' && !(item.meter || '').toLowerCase().includes('sub')) return false;
    if (maxRent && item.rent > Number(maxRent)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const haystack = `${item.name || ''} ${item.area || ''} ${item.type || ''} ${itemCategory}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const detailListing = listings.find((item) => item.id === detailListingId) || null;
  const detailPhotos = getListingPhotos(detailListing);
  const detailCanView = canViewListing(detailListing);

  const openDetailModal = (item) => {
    setDetailListingId(item.id);
    setActivePhotoIndex(0);
    setCopiedLink(false);
    setMediaTab(getListingPhotos(item).length ? 'photo' : item.video_url ? 'video' : 'map');
  };

  const openTenantUnlockModal = () => {
    setPayModal({
      kind: 'tenant',
      amount: 100,
      label: 'Unlock Gate Location & Caretaker Contacts (30 Days)',
    });
    setPayStatus('');
  };

  const openLandlordCheckout = (item) => {
    const pricing = calculateBundleAmount(
      item.category || (item.type === 'Plot / Land' ? 'Land for Sale' : 'Rental'),
      item.units_left
    );
    setPayModal({
      kind: 'landlord',
      listingId: item.id,
      amount: pricing.amount,
      label: `${pricing.label} — ${item.name}`,
    });
    setPayStatus('');
  };

  const handleCopyShareLink = async (item) => {
    const shareUrl = `${window.location.origin}/?house=${encodeURIComponent(item.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.prompt('Copy this share link:', shareUrl);
    }
  };

  const requireAdmin = (action) => {
    if (!ADMIN_PIN || isAdminUnlocked) {
      action();
      return;
    }
    setPinInput('');
    setPinError('');
    setPinModal({ action });
  };

  const handleVerifyPin = (e) => {
    e.preventDefault();
    if (pinInput.trim() === String(ADMIN_PIN).trim()) {
      setIsAdminUnlocked(true);
      try {
        sessionStorage.setItem(ADMIN_UNLOCK_KEY, 'true');
      } catch {
        // Ignore
      }
      const nextAction = pinModal?.action;
      setPinModal(null);
      setPinInput('');
      setPinError('');
      if (nextAction) nextAction();
    } else {
      setPinError('Incorrect Admin PIN. Try again.');
    }
  };

  const openEditForm = (item) => {
    setEditingListing(item);
    setExistingPhotos(getListingPhotos(item));
    setForm({
      name: item.name || '',
      area: item.area || '',
      category: item.category || (item.type === 'Plot / Land' ? 'Land for Sale' : 'Rental'),
      type: item.type || 'Bedsitter',
      unitsLeft: String(item.units_left ?? 1),
      availability: item.availability || 'Ready Now',
      rent: String(item.rent ?? ''),
      meter: item.meter || 'Direct KPLC Token',
      water: item.water || 'Borehole 24/7',
      phone: item.phone || '',
      lat: String(item.lat ?? DEFAULT_CENTER.lat),
      lng: String(item.lng ?? DEFAULT_CENTER.lng),
      mapsUrl: item.maps_url || '',
      photoFiles: [],
      videoFile: null,
      payNow: false,
    });
    setCoordError('');
    setGpsStatus('');
    setDetailListingId(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingListing(null);
    setExistingPhotos([]);
    setForm(EMPTY_FORM);
    setCoordError('');
    setGpsStatus('');
  };

  const handleUseGps = () => {
    setCoordError('');
    if (!navigator.geolocation) {
      setCoordError('GPS is not supported in this browser.');
      return;
    }
    setGpsStatus('Fetching gate coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setGpsStatus('Pinned to your current GPS location.');
      },
      () => {
        setGpsStatus('');
        setCoordError('Could not read GPS. Paste a Google Maps link or lat/lng manually.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const persistListing = async ({ addAnotherRoomType = false } = {}) => {
    setCoordError('');
    setErrorMsg('');
    if (!form.name.trim() || !form.rent) return;

    const coords = parseCoordsFromInput(form.lat, form.lng, form.mapsUrl);
    if (!coords) {
      setCoordError('Enter valid Latitude & Longitude (or a Google Maps URL containing coordinates).');
      return;
    }

    setSaving(true);
    try {
      const uploadedPhotos = [];
      for (const file of form.photoFiles || []) {
        const url = await uploadMedia(file, 'photos');
        uploadedPhotos.push(url);
      }

      const allPhotos = [...(editingListing ? existingPhotos : []), ...uploadedPhotos];
      const coverPhoto = allPhotos[0] || '';

      let videoUrl = editingListing ? editingListing.video_url || '' : '';
      if (form.videoFile) videoUrl = await uploadMedia(form.videoFile, 'videos');

      const payload = {
        name: form.name.trim(),
        area: form.area.trim() || 'Ongata Rongai',
        category: form.category,
        type: form.category === 'Land for Sale' ? 'Plot / Land' : form.type,
        units_left: Math.max(0, Number(form.unitsLeft) || 0),
        availability: form.availability.trim() || 'Ready Now',
        rent: Number(form.rent),
        meter: form.meter,
        water: form.water,
        internet: editingListing?.internet || 'Fiber Ready',
        phone: form.phone.trim() || '07XX XXX XXX',
        lat: coords.lat,
        lng: coords.lng,
        maps_url: form.mapsUrl.trim(),
        photo_url: coverPhoto,
        photo_urls: allPhotos,
        video_url: videoUrl,
      };

      if (editingListing) {
        const { data, error } = await supabase
          .from('listings')
          .update(payload)
          .eq('id', editingListing.id)
          .select()
          .single();

        if (error) throw error;

        saveMyListingId(data.id);
        setListings((prev) => prev.map((item) => (item.id === editingListing.id ? data : item)));
        setDetailListingId(data.id);
        setActivePhotoIndex(0);
        setMediaTab(form.videoFile ? 'video' : allPhotos.length ? 'photo' : mediaTab);
        closeForm();
      } else {
        const { data, error } = await supabase
          .from('listings')
          .insert([{ ...payload, landlord_paid: false }])
          .select()
          .single();

        if (error) throw error;

        saveMyListingId(data.id);
        setListings((prev) => [data, ...prev]);

        if (addAnotherRoomType) {
          setForm((prev) => ({
            ...prev,
            type: prev.type === 'Bedsitter' ? '1 Bedroom' : 'Bedsitter',
            unitsLeft: '1',
            rent: '',
            photoFiles: [],
            videoFile: null,
          }));
          setExistingPhotos([]);
          setGpsStatus('Saved! Now enter the next room type for this apartment.');
        } else {
          const shouldPay = form.payNow;
          closeForm();
          if (shouldPay) {
            openLandlordCheckout(data);
          } else {
            setDetailListingId(data.id);
          }
        }
      }
    } catch (err) {
      setErrorMsg(`Failed to save listing: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    await persistListing({ addAnotherRoomType: false });
  };

  const handleAdjustUnits = async (id, delta) => {
    const target = listings.find((item) => item.id === id);
    if (!target) return;
    const nextUnits = Math.max(0, (target.units_left ?? 0) + delta);

    setListings((prev) => prev.map((item) => (item.id === id ? { ...item, units_left: nextUnits } : item)));

    const { error } = await supabase.from('listings').update({ units_left: nextUnits }).eq('id', id);
    if (error) {
      setErrorMsg(`Could not update units: ${error.message}`);
      fetchListings();
    }
  };

  const handleConfirmPayment = async (e) => {
    e.preventDefault();
    const email = payerEmail.trim();
    if (!email || !email.includes('@')) {
      setPayStatus('Enter a valid email address for your payment receipt.');
      return;
    }
    if (!PAYSTACK_PUBLIC_KEY) {
      setPayStatus('Missing VITE_PAYSTACK_PUBLIC_KEY in environment variables.');
      return;
    }
    if (!window.PaystackPop) {
      setPayStatus('Paystack checkout script failed to load. Refresh and try again.');
      return;
    }

    setPayStatus('Opening Paystack M-Pesa checkout...');

    const handler = window.PaystackPop.setup({
      key: PAYSTACK_PUBLIC_KEY,
      email,
      amount: payModal.amount * 100,
      currency: 'KES',
      channels: ['mobile_money', 'card'],
      ref: `RC_${payModal.kind.toUpperCase()}_${Date.now()}`,
      metadata: {
        custom_fields: [{ display_name: 'Payment Purpose', variable_name: 'purpose', value: payModal.label }],
      },
      callback: (response) => {
        setPayStatus(`Payment verified (${response.reference}). Updating...`);
        if (payModal.kind === 'tenant') {
          setHasTenantPass(true);
          setPayStatus('Unlocked! Location & caretaker contacts are now active.');
          setTimeout(() => {
            setPayModal(null);
            setPayStatus('');
          }, 900);
        } else if (payModal.kind === 'landlord' && payModal.listingId) {
          supabase
            .from('listings')
            .update({ landlord_paid: true })
            .eq('id', payModal.listingId)
            .then(({ error }) => {
              if (!error) {
                setListings((prev) =>
                  prev.map((item) => (item.id === payModal.listingId ? { ...item, landlord_paid: true } : item))
                );
                setDetailListingId(payModal.listingId);
              }
              setPayStatus('Listing paid & now live on Rongai Cribs!');
              setTimeout(() => {
                setPayModal(null);
                setPayStatus('');
              }, 900);
            });
        }
      },
      onClose: () => {
        setPayStatus('Checkout closed before payment was completed.');
      },
    });

    handler.openIframe();
  };

  const formPricing = calculateBundleAmount(form.category, form.unitsLeft);
  const landSupportUrl = buildWhatsAppUrl(
    SUPPORT_WHATSAPP,
    'Hi Rongai Cribs Support, I want to sell/list land in Ongata Rongai.'
  );

  const detailCoordsLabel = detailListing
    ? `${Number(detailListing.lat).toFixed(5)}, ${Number(detailListing.lng).toFixed(5)}`
    : '';
  const detailMapEmbedUrl = detailListing
    ? `https://maps.google.com/maps?q=${detailListing.lat},${detailListing.lng}&z=18&output=embed`
    : '';
  const detailDirectionsUrl = detailListing
    ? `https://www.google.com/maps/dir/?api=1&destination=${detailListing.lat},${detailListing.lng}`
    : '';
  const detailStreetViewUrl = detailListing
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${detailListing.lat},${detailListing.lng}`
    : '';

  if (!userRole) {
    return (
      <div style={{ position: 'relative', fontFamily: 'Inter, system-ui, -apple-system, sans-serif', color: '#f8fafc', minHeight: '100vh', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '28px 20px', boxSizing: 'border-box' }}>
        <style>{AMBIENT_CSS}</style>
        <AmbientBackground />
        <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: '1320px', background: 'rgba(10, 16, 32, 0.72)', border: '1px solid rgba(148, 163, 184, 0.2)', borderRadius: '30px', padding: '44px 32px', backdropFilter: 'blur(20px)', boxShadow: '0 32px 90px rgba(0, 0, 0, 0.65)', textAlign: 'center' }}>
          <span style={{ display: 'inline-flex', fontSize: '11px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#7dd3fc', background: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)', padding: '6px 14px', borderRadius: '999px', marginBottom: '18px' }}>
            ✦ Ongata Rongai · Rentals, Airbnbs &amp; Land
          </span>
          <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(34px, 6vw, 54px)', fontWeight: 800, letterSpacing: '-0.035em' }}>
            Welcome to <span style={{ background: 'linear-gradient(90deg, #38bdf8, #34d399)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Rongai Cribs</span>
          </h1>
          <p style={{ margin: '0 auto 30px', maxWidth: '620px', fontSize: '15px', color: '#cbd5e1', lineHeight: 1.6 }}>
            Verified rentals, short-stay Airbnbs, and curated plots. Choose how you want to continue:
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '18px', textAlign: 'left' }}>
            <button onClick={() => chooseRole('tenant')} style={{ background: 'linear-gradient(155deg, rgba(56, 189, 248, 0.18), rgba(15, 23, 42, 0.88))', border: '1px solid rgba(56, 189, 248, 0.42)', borderRadius: '22px', padding: '26px 24px', color: '#f8fafc', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '26px' }}>🏠</span>
              <span style={{ fontSize: '19px', fontWeight: 800 }}>I’m looking for a house / Airbnb</span>
              <span style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: 1.5 }}>Browse rentals, Airbnbs &amp; plots. Unlock exact gate maps &amp; caretaker contacts for KSh 100.</span>
              <span style={{ marginTop: '8px', fontSize: '13px', fontWeight: 700, color: '#38bdf8' }}>Browse Listings →</span>
            </button>
            <button onClick={() => chooseRole('landlord')} style={{ background: 'linear-gradient(155deg, rgba(16, 185, 129, 0.18), rgba(15, 23, 42, 0.88))', border: '1px solid rgba(52, 211, 153, 0.42)', borderRadius: '22px', padding: '26px 24px', color: '#f8fafc', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '26px' }}>🔑</span>
              <span style={{ fontSize: '19px', fontWeight: 800 }}>I’m a Landlord / Host</span>
              <span style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: 1.5 }}>Rentals from KSh 300 (multi-unit discounts), Airbnbs KSh 300/unit, or sell land via support.</span>
              <span style={{ marginTop: '8px', fontSize: '13px', fontWeight: 700, color: '#34d399' }}>List Property →</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', fontFamily: 'Inter, system-ui, -apple-system, sans-serif', color: '#f8fafc', minHeight: '100vh', width: '100%' }}>
      <style>{AMBIENT_CSS}</style>
      <AmbientBackground />

      <div style={{ position: 'relative', zIndex: 1, width: '100%', padding: '18px 24px 68px', boxSizing: 'border-box' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap', background: 'rgba(10, 16, 32, 0.74)', border: '1px solid rgba(148, 163, 184, 0.18)', borderRadius: '22px', padding: '16px 22px', marginBottom: '16px', backdropFilter: 'blur(18px)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px', flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: '23px', fontWeight: 800, letterSpacing: '-0.03em' }}>Rongai Cribs</h1>
              <span style={{ fontSize: '10px', fontWeight: 800, color: userRole === 'landlord' ? '#34d399' : '#38bdf8', background: userRole === 'landlord' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(148, 163, 184, 0.25)', padding: '3px 9px', borderRadius: '999px' }}>
                {userRole === 'landlord' ? 'LANDLORD / HOST' : 'TENANT'}
              </span>
              {isAdminUnlocked && (
                <span style={{ fontSize: '10px', fontWeight: 800, color: '#fbbf24', background: 'rgba(251, 191, 36, 0.14)', padding: '3px 8px', borderRadius: '999px' }}>ADMIN</span>
              )}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#94a3b8' }}>
              Paid listings go live automatically. Unlock exact gate pins &amp; contacts for KSh 100.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <a href={landSupportUrl} target="_blank" rel="noreferrer" style={{ background: 'rgba(251, 191, 36, 0.14)', color: '#fde68a', border: '1px solid rgba(251, 191, 36, 0.35)', textDecoration: 'none', padding: '9px 13px', borderRadius: '12px', fontWeight: 700, fontSize: '12px' }}>
              Selling Land? Support
            </a>
            <button onClick={() => { setUserRole(''); setShowForm(false); }} style={{ background: 'rgba(30, 41, 59, 0.85)', color: '#cbd5e1', border: '1px solid rgba(148, 163, 184, 0.24)', padding: '9px 13px', borderRadius: '12px', fontWeight: 600, cursor: 'pointer', fontSize: '12px' }}>
              Switch Role
            </button>
            {userRole === 'tenant' && (
              hasTenantPass ? (
                <span style={{ background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(52, 211, 153, 0.38)', color: '#6ee7b7', padding: '9px 13px', borderRadius: '12px', fontSize: '12px', fontWeight: 700 }}>✓ Pass Active</span>
              ) : (
                <button onClick={openTenantUnlockModal} style={{ background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', color: '#0f172a', border: 'none', padding: '10px 15px', borderRadius: '12px', fontWeight: 800, cursor: 'pointer', fontSize: '13px' }}>
                  Unlock All · KSh 100
                </button>
              )
            )}
            {(userRole === 'landlord' || isAdminUnlocked) && (
              <button onClick={() => (showForm ? closeForm() : setShowForm(true))} style={{ background: showForm ? '#334155' : 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: '12px', fontWeight: 700, cursor: 'pointer', fontSize: '13px' }}>
                {showForm ? 'Close Form' : '+ List Property'}
              </button>
            )}
          </div>
        </header>

        {errorMsg && (
          <div style={{ background: 'rgba(69, 10, 10, 0.9)', border: '1px solid #991b1b', color: '#fca5a5', padding: '12px 14px', borderRadius: '12px', fontSize: '13px', marginBottom: '14px' }}>
            {errorMsg}
          </div>
        )}

        {/* Filter Toolbar */}
        <section style={{ background: 'rgba(10, 16, 32, 0.72)', border: '1px solid rgba(148, 163, 184, 0.18)', borderRadius: '18px', padding: '12px', marginBottom: '18px', backdropFilter: 'blur(16px)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px', alignItems: 'center' }}>
          <input type="text" placeholder="🔍 Search estate, Airbnb or plot..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} style={{ ...filterControlStyle, cursor: 'text' }} />
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={filterControlStyle} aria-label="Category">
            <option value="All">All Categories</option>
            {LISTING_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={filterControlStyle} aria-label="Room type">
            <option value="All">All Room Types</option>
            {UNIT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          <select value={maxRent} onChange={(e) => setMaxRent(e.target.value)} style={filterControlStyle} aria-label="Budget">
            {RENT_OPTIONS.map((opt) => <option key={opt.label} value={opt.value}>{opt.label}</option>)}
          </select>
          <select value={meterFilter} onChange={(e) => setMeterFilter(e.target.value)} style={filterControlStyle} aria-label="Meter type">
            <option value="All">⚡ All Meters</option>
            <option value="Direct">Direct KPLC Token</option>
            <option value="Sub-meter">Sub-meter</option>
          </select>
          {hasActiveFilters && (
            <button onClick={resetFilters} style={{ ...filterControlStyle, background: 'rgba(239, 68, 68, 0.16)', border: '1px solid rgba(248, 113, 113, 0.4)', color: '#fca5a5', fontWeight: 700 }}>
              Clear Filters
            </button>
          )}
        </section>

        {/* Listing Form */}
        {showForm && (
          <form onSubmit={handleSubmitForm} style={{ background: 'rgba(10, 16, 32, 0.9)', border: '1px solid rgba(148, 163, 184, 0.24)', padding: '22px', borderRadius: '22px', marginBottom: '22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', backdropFilter: 'blur(18px)' }}>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', color: '#38bdf8' }}>
                  {editingListing ? `Edit Listing: ${editingListing.name}` : 'Publish Property Listing'}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#94a3b8' }}>
                  Pricing: <strong>{formPricing.label}</strong> → <strong>KSh {formPricing.amount.toLocaleString()}</strong> · Post each room type separately (e.g. Bedsitter &amp; 1 Bedroom) for accurate filters.
                </p>
              </div>
              <button type="button" onClick={closeForm} style={{ background: 'transparent', color: '#94a3b8', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Cancel</button>
            </div>

            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={inputStyle} aria-label="Listing category">
              {LISTING_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input placeholder="Property / Apartment Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required style={inputStyle} />
            <input placeholder="Area / Estate (e.g. Nkaimurunya)" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} style={inputStyle} />
            {form.category !== 'Land for Sale' && (
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} style={inputStyle}>
                {UNIT_TYPES.filter((u) => u !== 'Plot / Land').map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            )}
            <input type="number" min="1" placeholder="Units Left (bundle 3+ / 10+)" value={form.unitsLeft} onChange={(e) => setForm({ ...form, unitsLeft: e.target.value })} required style={inputStyle} />
            <input placeholder="Availability (e.g. Ready Jan 1 / Nightly)" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} style={inputStyle} />
            <input type="number" placeholder={form.category === 'Airbnb' ? 'Price per Night (KSh)' : form.category === 'Land for Sale' ? 'Asking Price (KSh)' : 'Monthly Rent (KSh)'} value={form.rent} onChange={(e) => setForm({ ...form, rent: e.target.value })} required style={inputStyle} />
            <select value={form.meter} onChange={(e) => setForm({ ...form, meter: e.target.value })} style={inputStyle}>
              {METER_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={form.water} onChange={(e) => setForm({ ...form, water: e.target.value })} style={inputStyle}>
              {WATER_OPTIONS.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
            <input placeholder="Caretaker / Host Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={inputStyle} />
            <input placeholder="Latitude" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} style={inputStyle} />
            <input placeholder="Longitude" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} style={inputStyle} />
            <input placeholder="Optional Google Maps URL" value={form.mapsUrl} onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })} style={inputStyle} />

            <label style={{ background: 'rgba(7, 11, 22, 0.88)', border: '1px dashed #475569', padding: '11px 12px', borderRadius: '12px', fontSize: '12px', cursor: 'pointer', color: '#cbd5e1' }}>
              {editingListing ? `Existing: ${existingPhotos.length} · Add more photos` : `Photos (${form.photoFiles.length} selected)`}
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  const chosen = Array.from(e.target.files || []);
                  setForm((prev) => ({ ...prev, photoFiles: [...prev.photoFiles, ...chosen] }));
                }}
                style={{ display: 'block', marginTop: '6px', fontSize: '11px' }}
              />
            </label>

            <label style={{ background: 'rgba(7, 11, 22, 0.88)', border: '1px dashed #475569', padding: '11px 12px', borderRadius: '12px', fontSize: '12px', cursor: 'pointer', color: '#cbd5e1' }}>
              {editingListing?.video_url ? 'Replace Video (optional)' : 'Walkthrough Video (MP4/MOV)'}
              <input type="file" accept="video/*" onChange={(e) => setForm({ ...form, videoFile: e.target.files?.[0] || null })} style={{ display: 'block', marginTop: '6px', fontSize: '11px' }} />
            </label>

            {editingListing && existingPhotos.length > 0 && (
              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {existingPhotos.map((url, idx) => (
                  <div key={url} style={{ position: 'relative', width: '74px', height: '56px', borderRadius: '8px', overflow: 'hidden', border: '1px solid #334155' }}>
                    <img src={url} alt={`Saved ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      onClick={() => setExistingPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      style={{ position: 'absolute', top: '2px', right: '2px', background: 'rgba(0,0,0,0.75)', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '10px', cursor: 'pointer', padding: '1px 5px' }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', gridColumn: '1 / -1', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" onClick={handleUseGps} style={{ background: '#334155', color: '#fff', border: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 600, cursor: 'pointer' }}>
                Use Current GPS
              </button>
              {!editingListing && (
                <label style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '12px', color: '#cbd5e1' }}>
                  <input type="checkbox" checked={form.payNow} onChange={(e) => setForm({ ...form, payNow: e.target.checked })} />
                  Open KSh {formPricing.amount.toLocaleString()} Paystack M-Pesa checkout to publish
                </label>
              )}
              <button type="submit" disabled={saving} style={{ background: 'linear-gradient(135deg, #38bdf8, #2dd4bf)', color: '#06121e', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 800, cursor: saving ? 'wait' : 'pointer' }}>
                {saving ? 'Uploading & Saving...' : editingListing ? 'Save Changes' : `Save & Pay KSh ${formPricing.amount.toLocaleString()}`}
              </button>
              {!editingListing && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistListing({ addAnotherRoomType: true })}
                  style={{ background: '#1e293b', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', padding: '10px 16px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
                >
                  Save &amp; Add Another Room Type
                </button>
              )}
              {gpsStatus && <span style={{ fontSize: '12px', color: '#34d399' }}>{gpsStatus}</span>}
              {coordError && <span style={{ fontSize: '12px', color: '#f87171' }}>{coordError}</span>}
            </div>
          </form>
        )}

        {/* Feed */}
        {loading ? (
          <div style={{ padding: '56px 16px', textAlign: 'center', color: '#94a3b8' }}>Loading listings from Supabase...</div>
        ) : visibleListings.length === 0 ? (
          <div style={{ background: 'rgba(10, 16, 32, 0.78)', border: '1px solid rgba(148, 163, 184, 0.18)', borderRadius: '20px', padding: '40px 20px', textAlign: 'center', backdropFilter: 'blur(14px)' }}>
            <h3 style={{ margin: '0 0 8px' }}>No live listings match your filter</h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#94a3b8' }}>Unpaid listings stay hidden from clients until payment is confirmed.</p>
            {hasActiveFilters && (
              <button onClick={resetFilters} style={{ background: '#38bdf8', color: '#06121e', border: 'none', padding: '9px 18px', borderRadius: '10px', fontWeight: 800, cursor: 'pointer', fontSize: '13px' }}>Reset Filters</button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '18px' }}>
            {visibleListings.map((item) => {
              const photos = getListingPhotos(item);
              const hasPhoto = photos.length > 0;
              const hasVideo = Boolean(item.video_url);
              const category = item.category || (item.type === 'Plot / Land' ? 'Land for Sale' : 'Rental');
              const priceSuffix = category === 'Airbnb' ? '/night' : category === 'Land for Sale' ? '' : '/mo';
              const unlockedForCard = canViewListing(item);

              return (
                <article key={item.id} className="rc-card" onClick={() => openDetailModal(item)} style={{ background: 'rgba(10, 16, 32, 0.8)', border: '1px solid rgba(148, 163, 184, 0.18)', borderRadius: '22px', overflow: 'hidden', cursor: 'pointer', display: 'flex', flexDirection: 'column', backdropFilter: 'blur(16px)', boxShadow: '0 18px 42px rgba(0, 0, 0, 0.42)' }}>
                  <div style={{ position: 'relative', height: '195px', background: '#070b16', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {hasPhoto ? (
                      <img src={photos[0]} alt={item.name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <div style={{ textAlign: 'center', padding: '16px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 800, color: '#7dd3fc' }}>{unlockedForCard ? 'GATE MAP & DETAILS' : 'LOCKED GATE LOCATION'}</div>
                        <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>Tap to preview</div>
                      </div>
                    )}
                    <div style={{ position: 'absolute', top: '12px', left: '12px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ background: 'rgba(5, 8, 17, 0.82)', color: item.units_left > 0 ? '#34d399' : '#f87171', padding: '4px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                        {item.units_left > 0 ? `${item.units_left} left` : 'Full'}
                      </span>
                      <span style={{ background: 'rgba(56, 189, 248, 0.9)', color: '#06121e', padding: '4px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 800 }}>{category}</span>
                      {!item.landlord_paid && (
                        <span style={{ background: 'rgba(245, 158, 11, 0.92)', color: '#0f172a', padding: '4px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 800 }}>Unpaid Draft</span>
                      )}
                    </div>
                    <div style={{ position: 'absolute', bottom: '12px', right: '12px', background: 'rgba(5, 8, 17, 0.84)', color: '#f8fafc', padding: '4px 10px', borderRadius: '8px', fontSize: '11px', fontWeight: 600 }}>
                      {photos.length > 1 ? `${photos.length} Photos` : hasPhoto ? 'Photo' : 'Preview'}
                      {hasVideo ? ' + Video' : ''}
                    </div>
                  </div>

                  <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <h2 style={{ margin: 0, fontSize: '17px', lineHeight: 1.25, fontWeight: 700 }}>{item.name}</h2>
                      <span style={{ color: '#34d399', fontWeight: 800, fontSize: '15px', whiteSpace: 'nowrap' }}>KSh {Number(item.rent).toLocaleString()}{priceSuffix}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: '12.5px', color: '#94a3b8' }}>{item.area} · {item.availability}</p>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '8px', alignItems: 'center' }}>
                      <span style={{ background: 'rgba(56, 189, 248, 0.14)', color: '#7dd3fc', padding: '4px 10px', borderRadius: '8px', fontSize: '11px', fontWeight: 600 }}>{item.type}</span>
                      <span style={{ background: 'rgba(30, 41, 59, 0.88)', color: '#cbd5e1', padding: '4px 10px', borderRadius: '8px', fontSize: '11px' }}>{item.meter}</span>
                      <span style={{ marginLeft: 'auto', color: '#38bdf8', fontSize: '12px', fontWeight: 700 }}>{unlockedForCard ? 'Open →' : '🔒 Unlock →'}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Land Support CTA Banner */}
        <section style={{ marginTop: '28px', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(10, 16, 32, 0.88))', border: '1px solid rgba(251, 191, 36, 0.32)', borderRadius: '20px', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#fde68a' }}>Selling land in Ongata Rongai?</h3>
            <p style={{ margin: '3px 0 0', fontSize: '13px', color: '#cbd5e1' }}>Contact our support desk for direct plot verification, title checks, and featured buyer placement.</p>
          </div>
          <a href={landSupportUrl} target="_blank" rel="noreferrer" style={{ background: '#f59e0b', color: '#0f172a', textDecoration: 'none', padding: '10px 16px', borderRadius: '11px', fontWeight: 800, fontSize: '13px' }}>
            Contact Support on WhatsApp →
          </a>
        </section>
      </div>

      {/* Detail Modal */}
      {detailListing && (
        <div onClick={() => setDetailListingId(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.86)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px', zIndex: 40, overflowY: 'auto' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'rgba(13, 19, 36, 0.97)', border: '1px solid rgba(148, 163, 184, 0.24)', borderRadius: '24px', width: '100%', maxWidth: '720px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ position: 'sticky', top: 0, zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '14px 18px', background: 'rgba(13, 19, 36, 0.97)', borderBottom: '1px solid rgba(148, 163, 184, 0.14)' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '19px' }}>{detailListing.name}</h2>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#94a3b8' }}>{detailListing.area} · KSh {Number(detailListing.rent).toLocaleString()}</p>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button onClick={() => handleCopyShareLink(detailListing)} style={{ background: '#334155', color: '#f8fafc', border: 'none', borderRadius: '10px', padding: '8px 12px', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }}>{copiedLink ? 'Link Copied ✓' : 'Share Link'}</button>
                <button onClick={() => requireAdmin(() => openEditForm(detailListing))} style={{ background: '#0284c7', color: '#fff', border: 'none', borderRadius: '10px', padding: '8px 12px', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }}>Edit / Add Photos</button>
                <button onClick={() => setDetailListingId(null)} style={{ background: '#1e293b', color: '#f8fafc', border: '1px solid #475569', borderRadius: '10px', padding: '8px 12px', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }}>✕ Close</button>
              </div>
            </div>

            <div style={{ display: 'flex', borderBottom: '1px solid rgba(148, 163, 184, 0.14)', background: '#090d18' }}>
              {[
                { key: 'photo', label: detailPhotos.length ? `Photos (${detailPhotos.length}) ✓` : 'Photos' },
                { key: 'video', label: detailListing.video_url ? 'Video ✓' : 'Video' },
                { key: 'map', label: detailCanView ? 'Gate Map' : '🔒 Gate Map' },
              ].map((tab) => (
                <button key={tab.key} onClick={() => setMediaTab(tab.key)} style={{ flex: 1, padding: '12px 10px', border: 'none', borderBottom: mediaTab === tab.key ? '2px solid #38bdf8' : '2px solid transparent', cursor: 'pointer', fontWeight: 700, fontSize: '12px', background: mediaTab === tab.key ? 'rgba(13, 19, 36, 0.96)' : 'transparent', color: mediaTab === tab.key ? '#38bdf8' : '#94a3b8' }}>
                  {tab.label}
                </button>
              ))}
            </div>

            {mediaTab === 'photo' && (
              <div style={{ background: '#020617', padding: '12px' }}>
                {detailPhotos.length > 0 ? (
                  <>
                    <div style={{ height: '300px', borderRadius: '12px', overflow: 'hidden' }}>
                      <img src={detailPhotos[activePhotoIndex] || detailPhotos[0]} alt={detailListing.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                    {detailPhotos.length > 1 && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '10px', overflowX: 'auto', paddingBottom: '4px' }}>
                        {detailPhotos.map((url, idx) => (
                          <button key={url} type="button" onClick={() => setActivePhotoIndex(idx)} style={{ width: '74px', height: '54px', borderRadius: '8px', overflow: 'hidden', border: idx === activePhotoIndex ? '2px solid #38bdf8' : '1px solid #334155', padding: 0, cursor: 'pointer', flexShrink: 0 }}>
                            <img src={url} alt={`Thumb ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '13px' }}>No photos uploaded yet.</div>
                )}
              </div>
            )}

            {mediaTab === 'video' && (
              <div style={{ height: '310px', background: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}>
                {detailListing.video_url ? <video src={detailListing.video_url} controls playsInline style={{ width: '100%', maxHeight: '100%', borderRadius: '10px' }} /> : <span style={{ color: '#94a3b8', fontSize: '13px' }}>No video uploaded yet.</span>}
              </div>
            )}

            {mediaTab === 'map' && (
              detailCanView ? (
                <iframe title="Rongai Coordinate Map" width="100%" height="310" style={{ border: 0, display: 'block' }} loading="lazy" src={detailMapEmbedUrl} />
              ) : (
                <div style={{ height: '310px', background: 'radial-gradient(circle, rgba(30, 58, 138, 0.35), #020617 75%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
                  <div style={{ fontSize: '36px', marginBottom: '10px' }}>🔒</div>
                  <h3 style={{ margin: '0 0 6px', fontSize: '18px' }}>Exact Gate Location Locked</h3>
                  <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#94a3b8', maxWidth: '340px' }}>Located in <strong>{detailListing.area}</strong>. Unlock the exact GPS gate pin, Directions, Street View &amp; Caretaker contacts for KSh 100.</p>
                  <button onClick={openTenantUnlockModal} style={{ background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', color: '#0f172a', border: 'none', padding: '12px 20px', borderRadius: '12px', fontWeight: 800, fontSize: '14px', cursor: 'pointer' }}>
                    Unlock Location &amp; Contacts · KSh 100
                  </button>
                </div>
              )
            )}

            <div style={{ padding: '18px' }}>
              <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#cbd5e1', lineHeight: 1.55 }}>
                <strong>Meter:</strong> {detailListing.meter} · <strong>Water:</strong> {detailListing.water}
                <br />
                <strong>Gate Location:</strong>{' '}
                {detailCanView ? <code>{detailCoordsLabel}</code> : <span style={{ color: '#fbbf24', fontWeight: 600 }}>{detailListing.area} (Hidden until KSh 100 pass)</span>}
              </p>

              {(userRole === 'landlord' || isAdminUnlocked) && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
                  <button onClick={() => requireAdmin(() => handleAdjustUnits(detailListing.id, -1))} style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569', padding: '7px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}>-1 Unit</button>
                  <button onClick={() => requireAdmin(() => handleAdjustUnits(detailListing.id, 1))} style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569', padding: '7px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}>+1 Unit</button>
                  {!detailListing.landlord_paid && (
                    <button onClick={() => openLandlordCheckout(detailListing)} style={{ background: '#10b981', color: '#fff', border: 'none', padding: '7px 13px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}>Pay to Publish Live</button>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {detailCanView ? (
                  <>
                    <a href={detailDirectionsUrl} target="_blank" rel="noreferrer" style={{ background: '#10b981', color: '#fff', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px' }}>Directions</a>
                    <a href={detailStreetViewUrl} target="_blank" rel="noreferrer" style={{ background: '#38bdf8', color: '#0f172a', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px' }}>Street View</a>
                    <a href={`tel:${(detailListing.phone || '').replace(/\s/g, '')}`} style={{ background: '#334155', color: '#fff', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px' }}>Call: {detailListing.phone}</a>
                    <a href={buildWhatsAppUrl(detailListing.phone, `Hi, I saw ${detailListing.name} on Rongai Cribs. Is it available?`)} target="_blank" rel="noreferrer" style={{ background: '#22c55e', color: '#052e16', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 800, fontSize: '13px' }}>WhatsApp</a>
                  </>
                ) : (
                  <button onClick={openTenantUnlockModal} style={{ width: '100%', background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', color: '#0f172a', border: 'none', padding: '13px 16px', borderRadius: '12px', fontWeight: 800, fontSize: '14px', cursor: 'pointer' }}>
                    🔒 Unlock Gate Location, Directions &amp; {maskPhone(detailListing.phone)} — KSh 100
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Paystack Modal */}
      {payModal && (
        <div onClick={() => setPayModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.84)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 50 }}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={handleConfirmPayment} style={{ background: 'rgba(13, 19, 36, 0.97)', border: '1px solid rgba(148, 163, 184, 0.25)', borderRadius: '18px', padding: '22px', maxWidth: '390px', width: '100%' }}>
            <h3 style={{ margin: '0 0 6px', color: '#34d399' }}>Pay with M-Pesa (Paystack)</h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1' }}>{payModal.label} — <strong>KSh {payModal.amount.toLocaleString()}</strong></p>
            <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>Your Email (for M-Pesa receipt)</label>
            <input type="email" value={payerEmail} onChange={(e) => setPayerEmail(e.target.value)} placeholder="you@example.com" required style={{ ...inputStyle, marginBottom: '12px' }} />
            {payStatus && <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#fde68a' }}>{payStatus}</p>}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setPayModal(null)} style={{ background: '#334155', color: '#fff', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ background: '#10b981', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>Proceed to M-Pesa</button>
            </div>
          </form>
        </div>
      )}

      {/* Admin PIN Modal */}
      {pinModal && (
        <div onClick={() => setPinModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.84)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 60 }}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={handleVerifyPin} style={{ background: 'rgba(13, 19, 36, 0.97)', border: '1px solid rgba(148, 163, 184, 0.25)', borderRadius: '18px', padding: '22px', maxWidth: '340px', width: '100%' }}>
            <h3 style={{ margin: '0 0 6px', color: '#fbbf24' }}>Admin PIN Required</h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1' }}>Enter your 4-digit PIN to edit listings, view unpaid drafts, or adjust units.</p>
            <input type="password" inputMode="numeric" value={pinInput} onChange={(e) => setPinInput(e.target.value)} placeholder="••••" autoFocus required style={{ ...inputStyle, marginBottom: '10px', textAlign: 'center', letterSpacing: '0.35em', fontSize: '18px' }} />
            {pinError && <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#f87171' }}>{pinError}</p>}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setPinModal(null)} style={{ background: '#334155', color: '#fff', border: 'none', padding: '9px 14px', borderRadius: '10px', cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ background: '#38bdf8', color: '#0f172a', border: 'none', padding: '9px 16px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>Unlock</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
