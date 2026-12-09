"use client";

import { useState, useCallback, useMemo, useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { useRoomList } from "@/hooks/queries/useRoom";
import { useApartmentList } from "@/hooks/queries/useApartment";
import { useVenueList } from "@/hooks/queries/useVenue";
import { useBarsLoungeList } from "@/hooks/queries/useBarsLounge";
import { useDamageChargeList, usePolicyList } from "@/hooks/queries/usePolicies";
import PolicyCards from "@/components/PolicyCards";
import DatePicker from "@/components/DatePicker";
import Turnstile, { captchaSiteKeyFromError } from "@/components/Turnstile";
import { ApiRoom, ApiApartment, ApiVenue, ApiBar, ApiDamageCharge, ApiPolicy } from "@/types";
import * as bookingsApi from "@/services/endpoints/bookings";

// Types

type HotelRoom = {
  id: string; name: string; price: number; image: string;
  category: string; capacity: number; maxGuests: number; description: string;
  features: string[]; size?: number;
};
type Apartment = {
  id: string; name: string; price: number; image: string;
  type: string; bedrooms: number; maxGuests: number; bathrooms?: number;
  description: string; features: string[];
};
type Venue = {
  id: string; numericId: number; name: string; price: number; image: string;
  maxGuests: number; description: string; features: string[]; eventTypes: string[];
};
type Bar = {
  id: string; numericId: number; name: string; image: string;
  description: string; features: string[];
};

type Step = "services" | "properties" | "details" | "payment" | "sending" | "done";

type FormData = {
  title: string; firstName: string; lastName: string;
  countryCode: string; phone: string; email: string;
  service: string; selectedId: string; selectedName: string; selectedPrice: number; selectedImage: string;
  checkIn: string; checkOut: string; guests: string; specialRequests: string;
  eventType: string; reservationTime: string;
};

const ROOM_FALLBACK = "/images/gallery/hotel-1.jpg";
const APT_FALLBACK = "/images/gallery/hotel-3.jpg";
const VENUE_FALLBACK = "/images/gallery/exterior-1.jpg";
const BAR_FALLBACK = "/images/gallery/exterior-4.jpg";

function toHotelRoom(r: ApiRoom): HotelRoom {
  return {
    id: r.slug,
    name: r.name,
    price: parseFloat(r.price_per_night),
    image: r.media[0]?.url ?? r.media[1]?.url ?? ROOM_FALLBACK,
    category: r.category.label,
    capacity: r.max_guests,
    maxGuests: r.max_guests,
    description: r.description,
    features: r.features ?? [],
    size: r.size_sqm ?? undefined,
  };
}

function toApartment(a: ApiApartment): Apartment {
  return {
    id: a.slug,
    name: a.name,
    price: parseFloat(a.price_per_night),
    image: a.media[0]?.url ?? a.media[1]?.url ?? APT_FALLBACK,
    type: a.category.label,
    maxGuests: a.max_guests,
    bedrooms: a.bedroom_count ?? 1,
    description: a.description,
    features: a.features ?? [],
  };
}
function toVenue(v: ApiVenue): Venue {
  return {
    id: v.slug, numericId: v.id,
    name: v.name,
    price: parseFloat(v.price_per_day),
    image: v.media[0]?.url ?? v.media[1]?.url ?? VENUE_FALLBACK,
    maxGuests: v.max_capacity,
    description: v.description,
    features: v.features ?? [],
    eventTypes: v.event_types ?? [],
  };
}
function toBar(b: ApiBar): Bar {
  return {
    id: b.slug, numericId: b.id,
    name: b.name,
    image: b.media[0]?.url ?? b.media[1]?.url ?? BAR_FALLBACK,
    description: b.description,
    features: b.features ?? [],
  };
}

const SERVICES = [
  { key: "hotel",      icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5", label: "Hotel Room",       desc: "Nkrumah, Fela, Zik, Mandela Suite",   from: "From ₦28,000/night",   color: "bg-wine-gradient" },
  { key: "apartment",  icon: "M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z",                          label: "Luxury Apartment", desc: "1-BR, 2-BR, 3-BR & 4-BR units",       from: "From ₦100,000/night",  color: "bg-gold-gradient" },
  { key: "event-hall", icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z", label: "Event Hall", desc: "Nwando's Hall — up to 500 guests", from: "₦400,000/day", color: "bg-wine-gradient" },
  { key: "lounge-bar", icon: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z", label: "Lounge & Bar", desc: "Reserve a table at PaNDiN Lounge", from: "Reservation free", color: "bg-gold-gradient" },
  { key: "other",      icon: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z", label: "General Enquiry", desc: "Not sure? We will help you choose", from: "Contact us", color: "bg-gold-gradient" },
];

const COUNTRY_CODES = [
  { code: "+234", flag: "🇳🇬", name: "Nigeria" },
  { code: "+1",   flag: "🇺🇸", name: "USA" },
  { code: "+44",  flag: "🇬🇧", name: "UK" },
  { code: "+233", flag: "🇬🇭", name: "Ghana" },
  { code: "+27",  flag: "🇿🇦", name: "South Africa" },
  { code: "+254", flag: "🇰🇪", name: "Kenya" },
];

const TITLES = ["Mr.", "Mrs.", "Ms.", "Dr.", "Prof."];

function generateRef() {
  return "PDG-" + Math.random().toString(36).substring(2, 8).toUpperCase();
}

function nightsBetween(a: string, b: string) {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000));
}

// SummaryPanel

function SummaryPanel({ form }: { form: FormData }) {
  const nights = nightsBetween(form.checkIn, form.checkOut);
  const total = nights > 0 && form.selectedPrice > 0 ? nights * form.selectedPrice : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden sticky top-24">
      {form.selectedImage && (
        <div className="relative h-44 w-full">
          <Image src={form.selectedImage} alt={form.selectedName} fill className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
        </div>
      )}
      <div className="p-5">
        <h3 className="font-bold text-slate-800 text-base">{form.selectedName || "No property selected"}</h3>
        {form.service && (
          <span className="inline-block mt-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#5A0E24]/10 text-primary capitalize">
            {SERVICES.find((s) => s.key === form.service)?.label}
          </span>
        )}

        {form.selectedPrice > 0 && (
          <p className="text-xl font-black text-gold-dark mt-3">
            &#8358;{form.selectedPrice.toLocaleString()}
            <span className="text-sm font-normal text-slate-400">/night</span>
          </p>
        )}

        <div className="mt-4 space-y-2.5 text-sm border-t border-cream-dark pt-4">
          {form.checkIn && (
            <div className="flex justify-between">
              <span className="text-slate-500">Check-in</span>
              <span className="font-semibold text-slate-800">{new Date(form.checkIn).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
            </div>
          )}
          {form.checkOut && (
            <div className="flex justify-between">
              <span className="text-slate-500">Check-out</span>
              <span className="font-semibold text-slate-800">{new Date(form.checkOut).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
            </div>
          )}
          {nights > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">Duration</span>
              <span className="font-semibold text-slate-800">{nights} night{nights !== 1 ? "s" : ""}</span>
            </div>
          )}
          {form.guests && (
            <div className="flex justify-between">
              <span className="text-slate-500">Guests</span>
              <span className="font-semibold text-slate-800">{form.guests}</span>
            </div>
          )}
        </div>

        {total !== null && (
          <div className="mt-4 pt-4 border-t border-cream-dark">
            <div className="flex justify-between items-center">
              <span className="text-sm font-semibold text-slate-600">Estimated Total</span>
              <span className="text-lg font-black text-primary">&#8358;{total.toLocaleString()}</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">Deposit required to confirm booking</p>
          </div>
        )}

        <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
          <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          Secure booking &middot; Confirmed in 2 hrs
        </div>
      </div>
    </div>
  );
}

// Main component

function BookContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preService = searchParams.get("service") || "";
  const preId = searchParams.get("id") || "";
  const preCheckIn = searchParams.get("checkIn") || "";
  const preCheckOut = searchParams.get("checkOut") || "";
  const preGuests = searchParams.get("guests") || "";

  const { data: roomsResult } = useRoomList();
  const { data: aptsResult } = useApartmentList();
  const { data: venuesResult } = useVenueList();
  const { data: barsResult } = useBarsLoungeList();
  const { data: policiesResult } = usePolicyList();
  const { data: damageChargesResult } = useDamageChargeList();
  const policies: ApiPolicy[] = policiesResult?.data ?? [];
  const damageCharges: ApiDamageCharge[] = damageChargesResult?.data ?? [];

  const hotelRooms = useMemo(() => {
    const raw = (roomsResult?.data ?? []) as ApiRoom[];
    const seen = new Map<string, ApiRoom>();
    const avail = new Map<string, number>();
    for (const r of raw) {
      if (!seen.has(r.name)) { seen.set(r.name, r); avail.set(r.name, r.available_count); }
      else avail.set(r.name, avail.get(r.name)! + r.available_count);
    }
    return Array.from(seen.entries())
      .map(([name, r]) => ({ ...r, available_count: avail.get(name)! }))
      .filter((r) => r.available_count > 0)
      .map(toHotelRoom);
  }, [roomsResult]);

  const apartments = useMemo(() => {
    const raw = (aptsResult?.data ?? []) as ApiApartment[];
    const seen = new Map<string, ApiApartment>();
    const avail = new Map<string, number>();
    for (const a of raw) {
      if (!seen.has(a.name)) { seen.set(a.name, a); avail.set(a.name, a.available_count); }
      else avail.set(a.name, avail.get(a.name)! + a.available_count);
    }
    return Array.from(seen.entries())
      .map(([name, a]) => ({ ...a, available_count: avail.get(name)! }))
      .filter((a) => a.available_count > 0)
      .map(toApartment);
  }, [aptsResult]);

  const venues = useMemo(() => {
    return ((venuesResult?.data ?? []) as ApiVenue[])
      .filter((v) => v.status.value === "available")
      .map(toVenue);
  }, [venuesResult]);

  const bars = useMemo(() => {
    return ((barsResult?.data ?? []) as ApiBar[]).map(toBar);
  }, [barsResult]);

  const [bookingRef] = useState(generateRef);
  // Anti-spam: hidden honeypot field and time spent on the form.
  const [website, setWebsite] = useState("");
  const formStartedAt = useRef(0);
  // Security check, shown only when the API flags a submission as suspicious.
  const [captchaSiteKey, setCaptchaSiteKey] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaRound, setCaptchaRound] = useState(0);
  useEffect(() => {
    formStartedAt.current = Date.now();
  }, []);
  const [agreedToPolicy, setAgreedToPolicy] = useState(false);

  const [form, setForm] = useState<FormData>({
    title: "", firstName: "", lastName: "",
    countryCode: "+234", phone: "", email: "",
    service: preService,
    selectedId: "",
    selectedName: "",
    selectedPrice: 0,
    selectedImage: "",
    checkIn: preCheckIn, checkOut: preCheckOut, guests: preGuests, specialRequests: "",
    eventType: "", reservationTime: "",
  });

  // Preload form when API data arrives and a specific item is requested via URL
  useEffect(() => {
    if (!preId || form.selectedName) return;
    if (preService === "hotel") {
      const found = hotelRooms.find((r) => r.id === preId);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (found) setForm((f) => ({ ...f, selectedId: found.id, selectedName: found.name, selectedPrice: found.price, selectedImage: found.image }));
    } else if (preService === "apartment") {
      const found = apartments.find((a) => a.id === preId);
      if (found) setForm((f) => ({ ...f, selectedId: found.id, selectedName: found.name, selectedPrice: found.price, selectedImage: found.image }));
    } else if (preService === "event-hall") {
      const found = venues.find((v) => v.id === preId);
      if (found) setForm((f) => ({ ...f, selectedId: found.id, selectedName: found.name, selectedPrice: found.price, selectedImage: found.image }));
    } else if (preService === "lounge-bar") {
      const found = bars.find((b) => b.id === preId);
      if (found) setForm((f) => ({ ...f, selectedId: found.id, selectedName: found.name, selectedPrice: 0, selectedImage: found.image }));
    }
  }, [hotelRooms, apartments, venues, bars, preId, preService, form.selectedName]);

  const hasPreloaded = !!(preId && form.selectedName);

  const [step, setStep] = useState<Step>(() => {
    if (["hotel", "apartment", "event-hall", "lounge-bar"].includes(preService)) {
      return preId ? "details" : "properties";
    }
    return preService ? "details" : "services";
  });

  const set = (p: Partial<FormData>) => setForm((f) => ({ ...f, ...p }));

  const serviceProperties = useMemo(() => {
    if (form.service === "hotel") return hotelRooms;
    if (form.service === "apartment") return apartments;
    if (form.service === "event-hall") return venues;
    if (form.service === "lounge-bar") return bars;
    return [];
  }, [form.service, hotelRooms, apartments, venues, bars]);

  const selectedItem = form.service === "hotel"
    ? hotelRooms.find((r) => r.id === form.selectedId)
    : form.service === "apartment"
    ? apartments.find((a) => a.id === form.selectedId)
    : form.service === "event-hall"
    ? venues.find((v) => v.id === form.selectedId)
    : form.service === "lounge-bar"
    ? bars.find((b) => b.id === form.selectedId)
    : null;
  const maxGuests = (selectedItem as { maxGuests?: number } | null)?.maxGuests ?? 10;

  const _d = new Date();
  const today = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, "0")}-${String(_d.getDate()).padStart(2, "0")}`;
  const dayAfter = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    const n = new Date(y, m - 1, d + 1);
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  };
  const tomorrow = dayAfter(today);
  const minCheckOut = dayAfter(form.checkIn || today);
  const canProceedDetails = (() => {
    const base = !!(form.firstName.trim() && form.lastName.trim() && form.email.trim() && form.phone.trim());
    if (!base) return false;
    if (form.service === "hotel" || form.service === "apartment") {
      return !!(form.checkIn && form.checkOut && form.checkIn >= today && form.checkOut > form.checkIn && form.guests);
    }
    if (form.service === "event-hall") {
      return !!(form.checkIn && form.checkIn >= tomorrow && form.eventType && form.guests);
    }
    if (form.service === "lounge-bar") {
      return !!(form.checkIn && form.checkIn >= today && form.reservationTime && form.guests);
    }
    return true;
  })();

  function selectService(key: string) {
    set({ service: key, selectedId: "", selectedName: "", selectedPrice: 0, selectedImage: "" });
    if (["hotel", "apartment", "event-hall", "lounge-bar"].includes(key)) {
      setStep("properties");
    } else {
      setStep("details");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectProperty(id: string, name: string, price: number, image: string) {
    set({ selectedId: id, selectedName: name, selectedPrice: price, selectedImage: image });
    setStep("details");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleProceed(e: React.FormEvent) {
    e.preventDefault();
    setStep("payment");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const [bookingError, setBookingError] = useState("");

  const handleTransferConfirm = useCallback(async () => {
    setBookingError("");
    setStep("sending");
    try {
      const rawRooms = (roomsResult?.data ?? []) as ApiRoom[];
      const rawApts = (aptsResult?.data ?? []) as ApiApartment[];
      const rawVenues = (venuesResult?.data ?? []) as ApiVenue[];
      const rawBars = (barsResult?.data ?? []) as ApiBar[];
      const guestCommon = {
        guest_name: `${form.title} ${form.firstName} ${form.lastName}`.trim(),
        guest_email: form.email,
        guest_phone: `${form.countryCode}${form.phone}`,
        num_guests: parseInt(form.guests) || 1,
        message: form.specialRequests || undefined,
        website: website || undefined,
        form_elapsed_ms: Date.now() - formStartedAt.current,
        captcha_token: captchaToken || undefined,
      };
      if (form.service === "hotel" || form.service === "apartment") {
        const numericId = form.service === "hotel"
          ? rawRooms.find((r) => r.slug === form.selectedId)?.id
          : rawApts.find((a) => a.slug === form.selectedId)?.id;
        if (numericId) {
          await bookingsApi.create({
            ...guestCommon,
            service_type: form.service,
            room_type_id: numericId,
            check_in_date: form.checkIn,
            check_out_date: form.checkOut,
          });
        }
      } else if (form.service === "event-hall") {
        const venue = rawVenues.find((v) => v.slug === form.selectedId);
        if (venue) {
          await bookingsApi.create({
            ...guestCommon,
            service_type: "event_hall",
            venue_id: venue.id,
            event_date: form.checkIn,
            event_type: form.eventType,
          });
        }
      } else if (form.service === "lounge-bar") {
        const bar = rawBars.find((b) => b.slug === form.selectedId);
        if (bar) {
          await bookingsApi.create({
            ...guestCommon,
            service_type: "lounge_bar",
            bar_venue_id: bar.id,
            reservation_date: form.checkIn,
            reservation_time: form.reservationTime,
          });
        }
      }
      setStep("done");
    } catch (err) {
      const siteKey = captchaSiteKeyFromError(err);
      if (siteKey) {
        setCaptchaSiteKey(siteKey);
        setCaptchaToken("");
        setCaptchaRound((n) => n + 1);
        setBookingError("Please complete the security check below, then confirm again.");
        setStep("payment");
        return;
      }
      setBookingError("We could not submit your booking. Please check your connection and try again, or call +234 (0) 705 442 2968.");
      setStep("payment");
    }
  }, [form, website, captchaToken, roomsResult, aptsResult, venuesResult, barsResult]);

  // Step: Services

  if (step === "services") {
    return (
      <div className="min-h-screen bg-cream">
        <div className="relative bg-wine-gradient pt-36 pb-20 md:pt-40 text-center px-4 overflow-hidden">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[36rem] h-72 rounded-full bg-gold/15 blur-3xl" />
          <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-gold/70 to-transparent" />
          <div className="relative">
            <p className="hero-enter text-gold-light text-xs font-semibold uppercase tracking-[0.35em] mb-4">PaNDiN Group</p>
            <h1 className="hero-enter font-serif text-4xl md:text-6xl font-semibold text-white mb-4" style={{ "--enter-delay": "150ms" } as React.CSSProperties}>
              Book Your <span className="italic text-gold-gradient">Experience</span>
            </h1>
            <div className="gold-divider mx-auto mb-5" />
            <p className="hero-enter text-white/70 text-base max-w-md mx-auto" style={{ "--enter-delay": "300ms" } as React.CSSProperties}>Choose a service below and we will walk you through the rest.</p>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {SERVICES.map((s) => (
              <button
                key={s.key}
                onClick={() => selectService(s.key)}
                className="bg-white rounded-2xl p-6 border-2 border-cream-dark hover:border-[#5A0E24] hover:shadow-xl transition-all duration-200 text-left group flex flex-col gap-4"
              >
                <div className={`w-12 h-12 rounded-xl ${s.color} flex items-center justify-center`}>
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d={s.icon} />
                  </svg>
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-base group-hover:text-[#5A0E24] transition-colors">{s.label}</h3>
                  <p className="text-slate-500 text-sm mt-1 leading-snug">{s.desc}</p>
                </div>
                <div className="flex items-center justify-between mt-auto pt-2 border-t border-cream-dark">
                  <span className="text-gold-dark font-semibold text-xs">{s.from}</span>
                  <svg className="w-4 h-4 text-slate-400 group-hover:text-[#5A0E24] transition-colors" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Step: Properties

  if (step === "properties") {
    const svc = SERVICES.find((s) => s.key === form.service);
    return (
      <div className="min-h-screen bg-cream">
        <div className="bg-white border-b border-cream-dark px-4 py-4">
          <div className="max-w-6xl mx-auto flex items-center gap-4">
            <button onClick={() => setStep("services")} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
            <div className="h-4 w-px bg-slate-200" />
            <div className="flex items-center gap-2">
              <div className={`w-7 h-7 rounded-lg ${svc?.color} flex items-center justify-center`}>
                <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d={svc?.icon} />
                </svg>
              </div>
              <span className="font-semibold text-slate-800 text-sm">{svc?.label}</span>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="mb-8">
            <h2 className="text-2xl font-serif font-semibold text-wine">Select your {svc?.label}</h2>
            <p className="text-slate-500 text-sm mt-1">Click a property to view details and proceed to booking.</p>
          </div>

          {form.service === "hotel" || form.service === "apartment" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {(serviceProperties as (HotelRoom | Apartment)[]).map((item) => {
                const room = item as HotelRoom;
                const apt = item as Apartment;
                const isHotel = form.service === "hotel";
                const badge = isHotel ? room.category : apt.type?.replace("-", " ");
                const capacity = isHotel ? `Up to ${room.capacity} guests` : `${apt.bedrooms} bed${apt.bedrooms > 1 ? "s" : ""}`;
                return (
                  <div key={item.id} className="card-luxe bg-white rounded-2xl border border-cream-dark shadow-sm overflow-hidden group hover:border-[#5A0E24]/30 flex flex-col">
                    <div className="relative h-52 overflow-hidden">
                      <Image src={item.image} alt={item.name} fill className="object-cover group-hover:scale-105 transition-transform duration-500" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
                      <span className="absolute top-3 left-3 bg-[#5A0E24] text-white text-xs font-bold px-2.5 py-1 rounded-full capitalize">{badge}</span>
                      <span className="absolute top-3 right-3 bg-green-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">Available</span>
                    </div>
                    <div className="p-5 flex flex-col flex-1">
                      <h3 className="font-bold text-slate-800 text-base">{item.name}</h3>
                      <p className="text-slate-500 text-xs mt-1.5 leading-relaxed line-clamp-2">{item.description}</p>
                      <div className="flex items-center gap-3 mt-3 text-xs text-slate-500">
                        <span className="flex items-center gap-1">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          {capacity}
                        </span>
                        {(item as HotelRoom).size && (
                          <span className="flex items-center gap-1">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                            </svg>
                            {(item as HotelRoom).size} m&sup2;
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {item.features.slice(0, 3).map((f) => (
                          <span key={f} className="text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">{f}</span>
                        ))}
                      </div>
                      <div className="flex items-center justify-between mt-auto pt-4 border-t border-cream-dark">
                        <div>
                          <span className="text-xl font-black text-gold-dark">&#8358;{item.price.toLocaleString()}</span>
                          <span className="text-xs text-slate-400 ml-1">/night</span>
                        </div>
                        <button onClick={() => selectProperty(item.id, item.name, item.price, item.image)}
                          className="btn-wine px-4 py-2 text-xs font-bold rounded-full">
                          Book Now
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : form.service === "event-hall" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {(serviceProperties as Venue[]).map((venue) => (
                <div key={venue.id} className="card-luxe bg-white rounded-2xl border border-cream-dark shadow-sm overflow-hidden group hover:border-blue-500/30 flex flex-col">
                  <div className="relative h-52 overflow-hidden">
                    <Image src={venue.image} alt={venue.name} fill className="object-cover group-hover:scale-105 transition-transform duration-500" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
                    <span className="absolute top-3 left-3 bg-blue-700 text-white text-xs font-bold px-2.5 py-1 rounded-full">Event Hall</span>
                    <span className="absolute top-3 right-3 bg-green-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">Available</span>
                  </div>
                  <div className="p-5 flex flex-col flex-1">
                    <h3 className="font-bold text-slate-800 text-base">{venue.name}</h3>
                    <p className="text-slate-500 text-xs mt-1.5 leading-relaxed line-clamp-2">{venue.description}</p>
                    <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        Up to {venue.maxGuests} guests
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {venue.eventTypes.slice(0, 3).map((t) => (
                        <span key={t} className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full">{t}</span>
                      ))}
                    </div>
                    <div className="flex items-center justify-between mt-auto pt-4 border-t border-cream-dark">
                      <div>
                        <span className="text-xl font-black text-gold-dark">&#8358;{venue.price.toLocaleString()}</span>
                        <span className="text-xs text-slate-400 ml-1">/day</span>
                      </div>
                      <button onClick={() => selectProperty(venue.id, venue.name, venue.price, venue.image)}
                        className="px-4 py-2 bg-blue-700 text-white text-xs font-bold rounded-xl hover:bg-blue-800 transition-colors">
                        Reserve
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : form.service === "lounge-bar" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {(serviceProperties as Bar[]).map((bar) => (
                <div key={bar.id} className="card-luxe bg-white rounded-2xl border border-cream-dark shadow-sm overflow-hidden group hover:border-purple-500/30 flex flex-col">
                  <div className="relative h-52 overflow-hidden">
                    <Image src={bar.image} alt={bar.name} fill className="object-cover group-hover:scale-105 transition-transform duration-500" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
                    <span className="absolute top-3 left-3 bg-purple-700 text-white text-xs font-bold px-2.5 py-1 rounded-full">Lounge & Bar</span>
                    <span className="absolute top-3 right-3 bg-green-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">Open</span>
                  </div>
                  <div className="p-5 flex flex-col flex-1">
                    <h3 className="font-bold text-slate-800 text-base">{bar.name}</h3>
                    <p className="text-slate-500 text-xs mt-1.5 leading-relaxed line-clamp-2">{bar.description}</p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {bar.features.slice(0, 4).map((f) => (
                        <span key={f} className="text-[10px] px-2 py-0.5 bg-purple-50 text-purple-700 rounded-full">{f}</span>
                      ))}
                    </div>
                    <div className="flex items-center justify-between mt-auto pt-4 border-t border-cream-dark">
                      <span className="text-sm font-semibold text-slate-500">Reservation free</span>
                      <button onClick={() => selectProperty(bar.id, bar.name, 0, bar.image)}
                        className="px-4 py-2 bg-purple-700 text-white text-xs font-bold rounded-xl hover:bg-purple-800 transition-colors">
                        Reserve Table
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Step: Details

  if (step === "details") {
    const svc = SERVICES.find((s) => s.key === form.service);
    return (
      <div className="min-h-screen bg-cream">
        <div className="bg-white border-b border-cream-dark px-4 py-4">
          <div className="max-w-6xl mx-auto flex items-center gap-4">
            <button
              onClick={() => {
                if (hasPreloaded) {
                  router.back();
                } else {
                  setStep(["hotel", "apartment", "event-hall", "lounge-bar"].includes(form.service) ? "properties" : "services");
                }
              }}
              className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
            <div className="h-4 w-px bg-slate-200" />
            <span className="text-sm text-slate-500">
              {svc?.label}{form.selectedName ? ` · ${form.selectedName}` : ""}
            </span>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Form */}
            <div className="lg:col-span-2">
              <form onSubmit={handleProceed} className="space-y-8">
                {/* Honeypot: hidden from people, filled in by bots */}
                <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
                  <label>
                    Website
                    <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </label>
                </div>

                {/* Personal details */}
                <div className="bg-white rounded-2xl border border-cream-dark shadow-sm p-6 space-y-5">
                  <div>
                    <h2 className="text-lg font-serif font-semibold text-wine">Your personal details</h2>
                    <p className="text-xs text-slate-400 mt-1">We&apos;ll use these to send your booking confirmation.</p>
                  </div>

                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-3">
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Title</label>
                      <select
                        value={form.title}
                        onChange={(e) => set({ title: e.target.value })}
                        className="w-full px-3 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 bg-white text-slate-700"
                      >
                        <option value="">&mdash;</option>
                        {TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div className="col-span-9 sm:col-span-4">
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">First name *</label>
                      <input
                        type="text" required value={form.firstName}
                        onChange={(e) => set({ firstName: e.target.value })}
                        placeholder="e.g. Taiwo"
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 placeholder-slate-300"
                      />
                    </div>
                    <div className="col-span-12 sm:col-span-5">
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Last name *</label>
                      <input
                        type="text" required value={form.lastName}
                        onChange={(e) => set({ lastName: e.target.value })}
                        placeholder="e.g. Oyedokun"
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 placeholder-slate-300"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-4">
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Country code</label>
                      <select
                        value={form.countryCode}
                        onChange={(e) => set({ countryCode: e.target.value })}
                        className="w-full px-3 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 bg-white text-slate-700"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>{c.flag} {c.code}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-8">
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Phone number *</label>
                      <input
                        type="tel" required value={form.phone}
                        onChange={(e) => set({ phone: e.target.value })}
                        placeholder="800 000 0000"
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 placeholder-slate-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">E-mail address *</label>
                    <input
                      type="email" required value={form.email}
                      onChange={(e) => set({ email: e.target.value })}
                      placeholder="your@email.com"
                      className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 placeholder-slate-300"
                    />
                  </div>
                </div>

                {/* Stay / Event / Reservation details — conditional per service type */}
                {(form.service === "hotel" || form.service === "apartment") && (
                  <div className="bg-white rounded-2xl border border-cream-dark shadow-sm p-6 space-y-5">
                    <h2 className="text-lg font-serif font-semibold text-wine">Stay details</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <span className="text-xs font-semibold text-gold-dark uppercase tracking-wide block mb-1.5">Check-in *</span>
                        <DatePicker value={form.checkIn} min={today}
                          onChange={(v) => set({ checkIn: v, checkOut: form.checkOut && v && form.checkOut <= v ? "" : form.checkOut })}
                          rangeStart={form.checkIn} rangeEnd={form.checkOut} placeholder="Add date" ariaLabel="Check-in date" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-gold-dark uppercase tracking-wide block mb-1.5">Check-out *</span>
                        <DatePicker value={form.checkOut} min={minCheckOut}
                          onChange={(v) => set({ checkOut: v })}
                          rangeStart={form.checkIn} rangeEnd={form.checkOut} placeholder="Add date" ariaLabel="Check-out date" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Guests *</label>
                        <select required value={form.guests} onChange={(e) => set({ guests: e.target.value })}
                          className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 bg-white">
                          <option value="">Select</option>
                          {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={String(n)}>{n} guest{n > 1 ? "s" : ""}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Special Requests</label>
                      <textarea value={form.specialRequests} onChange={(e) => set({ specialRequests: e.target.value })} rows={3}
                        placeholder="Any special requirements, dietary needs, or requests..."
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 resize-none placeholder-slate-300" />
                    </div>
                  </div>
                )}

                {form.service === "event-hall" && (
                  <div className="bg-white rounded-2xl border border-cream-dark shadow-sm p-6 space-y-5">
                    <h2 className="text-lg font-serif font-semibold text-wine">Event Details</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <span className="text-xs font-semibold text-gold-dark uppercase tracking-wide block mb-1.5">Event Date *</span>
                        <DatePicker value={form.checkIn} min={tomorrow}
                          onChange={(v) => set({ checkIn: v })}
                          placeholder="Select date" ariaLabel="Event date" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Event Type *</label>
                        <select required value={form.eventType} onChange={(e) => set({ eventType: e.target.value })}
                          className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 bg-white">
                          <option value="">Select type</option>
                          {((venues.find((v) => v.id === form.selectedId)?.eventTypes) ?? ["Wedding", "Conference", "Birthday", "Seminar", "Corporate", "Other"]).map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Guests *</label>
                        <select required value={form.guests} onChange={(e) => set({ guests: e.target.value })}
                          className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 bg-white">
                          <option value="">Select</option>
                          {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={String(n)}>{n} guest{n > 1 ? "s" : ""}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Special Requests</label>
                      <textarea value={form.specialRequests} onChange={(e) => set({ specialRequests: e.target.value })} rows={3}
                        placeholder="Theme, catering preferences, décor requirements..."
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 resize-none placeholder-slate-300" />
                    </div>
                  </div>
                )}

                {form.service === "lounge-bar" && (
                  <div className="bg-white rounded-2xl border border-cream-dark shadow-sm p-6 space-y-5">
                    <h2 className="text-lg font-serif font-semibold text-wine">Reservation Details</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <span className="text-xs font-semibold text-gold-dark uppercase tracking-wide block mb-1.5">Reservation Date *</span>
                        <DatePicker value={form.checkIn} min={today}
                          onChange={(v) => set({ checkIn: v })}
                          placeholder="Select date" ariaLabel="Reservation date" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Reservation Time *</label>
                        <input type="time" required value={form.reservationTime}
                          onChange={(e) => set({ reservationTime: e.target.value })}
                          className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Guests *</label>
                        <select required value={form.guests} onChange={(e) => set({ guests: e.target.value })}
                          className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 bg-white">
                          <option value="">Select</option>
                          {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={String(n)}>{n} guest{n > 1 ? "s" : ""}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">Special Requests</label>
                      <textarea value={form.specialRequests} onChange={(e) => set({ specialRequests: e.target.value })} rows={3}
                        placeholder="Occasion, seating preferences, dietary requirements..."
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gold/40 resize-none placeholder-slate-300" />
                    </div>
                  </div>
                )}

                {/* Guest Policies */}
                <div className="bg-white rounded-2xl border border-cream-dark shadow-sm p-6 space-y-4">
                  <div className="flex items-center gap-2 mb-1">
                    <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <h2 className="text-lg font-serif font-semibold text-wine">Guest Policies</h2>
                  </div>

                  <PolicyCards policies={policies} damageCharges={damageCharges} cardClassName="bg-slate-50" />

                  {/* Agreement checkbox */}
                  <label className="flex items-start gap-3 cursor-pointer group mt-2">
                    <div className="relative mt-0.5 shrink-0">
                      <input
                        type="checkbox"
                        checked={agreedToPolicy}
                        onChange={(e) => setAgreedToPolicy(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-5 h-5 rounded border-2 border-slate-300 peer-checked:bg-[#5A0E24] peer-checked:border-[#5A0E24] transition-colors flex items-center justify-center">
                        {agreedToPolicy && (
                          <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </div>
                    </div>
                    <span className="text-sm text-slate-600 leading-snug">
                      I have read and agree to the <strong className="text-slate-800">Guest Policies</strong> above, including the cancellation, refund, and damage policies.
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!canProceedDetails || !agreedToPolicy}
                  className="btn-wine w-full py-4 font-bold rounded-2xl shadow-md text-base disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  Proceed to Payment
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
                <p className="text-xs text-slate-400 text-center">No charge until payment is confirmed &middot; Booking held for 24 hours</p>
              </form>
            </div>

            {/* Summary */}
            <div className="lg:col-span-1">
              <SummaryPanel form={form} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Step: Done (pending verification)

  if (step === "done") {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center px-4 py-16">
        <div className="bg-white rounded-3xl shadow-lg border border-cream-dark max-w-md w-full p-8 text-center">
          <div className="w-20 h-20 rounded-full bg-gold/15 flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-gold-dark" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>

          <h2 className="text-2xl font-serif font-semibold text-wine mb-2">Booking Submitted</h2>
          <p className="text-slate-500 text-sm leading-relaxed mb-6">
            Your booking request has been received. Our team will verify your transfer and confirm within <strong className="text-slate-700">2 hours</strong>. You will be contacted at <strong className="text-slate-700">{form.email}</strong> once confirmed.
          </p>

          <div className="bg-cream rounded-2xl p-5 mb-6">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Booking Reference</p>
            <p className="text-2xl font-black text-primary tracking-widest">{bookingRef}</p>
            <p className="text-xs text-slate-400 mt-1">Keep this reference for your records</p>
          </div>

          <div className="space-y-2 text-sm mb-6">
            {[
              { label: "Service", value: SERVICES.find((s) => s.key === form.service)?.label ?? form.service },
              form.selectedName ? { label: "Selection", value: form.selectedName } : null,
              form.checkIn ? { label: form.service === "lounge-bar" ? "Date" : "Check-in", value: new Date(form.checkIn).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) } : null,
              form.checkOut ? { label: "Check-out", value: new Date(form.checkOut).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) } : null,
            ].filter(Boolean).map((item) => (
              <div key={item!.label} className="flex justify-between text-sm border-b border-cream-dark pb-2">
                <span className="text-slate-400">{item!.label}</span>
                <span className="font-semibold text-slate-700">{item!.value}</span>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2.5 p-4 bg-cream border border-gold/30 rounded-xl text-left mb-6">
            <svg className="w-4 h-4 text-gold shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-xs text-gold-dark">Your booking is <strong>pending</strong> until our team verifies the transfer. For urgent enquiries call <strong>+234 (0) 705 442 2968</strong>.</p>
          </div>

          <Link href="/" className="btn-wine block w-full py-3 font-bold rounded-2xl text-sm">
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  // Step: Payment

  return (
    <div className="min-h-screen bg-cream">
      <div className="bg-wine-gradient py-10 text-center px-4">
        <p className="text-white/70 text-sm mb-2">Booking Reference</p>
        <h1 className="text-2xl font-black text-white tracking-widest">{bookingRef}</h1>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Summary */}
          <div className="lg:col-span-1 order-2 lg:order-1">
            <SummaryPanel form={form} />
            <div className="mt-4 bg-white rounded-2xl border border-cream-dark shadow-sm p-5 text-sm space-y-3">
              <h4 className="font-bold text-slate-700 text-xs uppercase tracking-wide">Guest Details</h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-400">Name</span><span className="font-medium">{form.title} {form.firstName} {form.lastName}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Phone</span><span className="font-medium">{form.countryCode}{form.phone}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Email</span><span className="font-medium truncate max-w-32">{form.email}</span></div>
              </div>
            </div>
          </div>

          {/* Payment */}
          <div className="lg:col-span-2 order-1 lg:order-2 space-y-5">
            <div>
              <h2 className="text-2xl font-serif font-semibold text-wine">Complete Your Payment</h2>
              <p className="text-slate-500 text-sm mt-1">Transfer the deposit to the account below, then click confirm.</p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-[#5A0E24]/20 p-6 shadow-sm">
              <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
                Bank Transfer Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { label: "Bank Name", value: "United Bank for Africa (UBA)" },
                  { label: "Account Name", value: "PANDIN HOTEL & EVENT PLACE" },
                  { label: "Account Number", value: "1027466817" },
                ].map((item) => (
                  <div key={item.label} className="bg-cream rounded-xl p-4">
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{item.label}</div>
                    <div className="font-bold text-slate-800 text-sm">{item.value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-cream rounded-2xl p-5 space-y-4">
              <h3 className="font-bold text-slate-800 text-sm">What Happens Next?</h3>
              {[
                { n: "1", title: "Transfer the deposit", desc: "Send payment to the GTBank account above using your booking reference." },
                { n: "2", title: "Click confirm below", desc: "After transferring, click the button — your receipt will be emailed instantly." },
                { n: "3", title: "We verify & confirm", desc: "Our team confirms your payment within 2 hours and sends your booking voucher." },
              ].map((s) => (
                <div key={s.n} className="flex gap-3">
                  <div className="w-7 h-7 rounded-full bg-[#5A0E24] text-white text-xs font-bold flex items-center justify-center shrink-0">{s.n}</div>
                  <div>
                    <p className="font-semibold text-slate-800 text-sm">{s.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-3 p-4 bg-cream border border-gold/40 rounded-xl text-sm">
              <svg className="w-5 h-5 text-gold shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-gold-dark">Booking held for <strong>24 hours</strong>. Not confirmed until payment is received. Call <strong>+234 (0) 705 442 2968</strong> for urgent help.</p>
            </div>

            {captchaSiteKey && <Turnstile key={captchaRound} siteKey={captchaSiteKey} onToken={setCaptchaToken} />}

            {bookingError && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">{bookingError}</p>
            )}

            <button
              onClick={handleTransferConfirm}
              disabled={step === "sending"}
              className="btn-wine w-full py-4 font-bold rounded-2xl shadow-md text-base disabled:opacity-60 flex items-center justify-center gap-3"
            >
              {step === "sending" ? (
                <>
                  <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  Sending Receipt...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  Yes, I Have Made the Transfer
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-4 border-[#5A0E24] border-t-transparent rounded-full" />
      </div>
    }>
      <BookContent />
    </Suspense>
  );
}
