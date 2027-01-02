import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { compressLicenseImage } from '@/services/mediaService';
import { customerPortalService, type CustomerPortalProfile, type CustomerPortalTicket } from '@/services/customerPortalService';
import { CustomerIdPhotoField } from '@/components/customers/CustomerIdPhotoField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, LogOut, Scale } from 'lucide-react';
import { toast } from 'sonner';

export default function CustomerPortalPage() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<CustomerPortalProfile | null>(null);
  const [tickets, setTickets] = useState<CustomerPortalTicket[]>([]);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const session = await customerPortalService.session();
      if (!session.profile) {
        navigate('/customer/login', { replace: true });
        return;
      }
      setProfile(session.profile);
      setPhone(session.profile.phone);
      setAddress(session.profile.address);
      const history = await customerPortalService.tickets();
      setTickets(history.tickets);
    } catch {
      navigate('/customer/login', { replace: true });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await customerPortalService.updateProfile(phone, address);
      setProfile(result.profile);
      toast.success('Contact info updated');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update profile');
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressLicenseImage(file);
      const result = await customerPortalService.uploadIdPhoto(compressed);
      setProfile(result.profile);
      toast.success('ID photo updated');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to upload ID photo');
    }
  };

  const logout = async () => {
    await customerPortalService.logout();
    navigate('/customer/login', { replace: true });
  };

  if (loading || !profile) {
    return <div className="app-safe-screen grid min-h-screen place-items-center bg-slate-950 text-slate-300"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 px-4 pb-6 pt-[calc(1.5rem+var(--app-safe-area-top))] text-slate-100">
      <div className="mx-auto w-full max-w-lg space-y-5 md:max-w-4xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><Scale className="h-5 w-5 text-emerald-400" /><h1 className="text-xl font-black">Your yard account</h1></div>
          <Button variant="ghost" onClick={() => void logout()} className="text-slate-300"><LogOut className="mr-1.5 h-4 w-4" /> Log out</Button>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-lg font-bold">{profile.fullName}</p>
              <p className="text-sm text-slate-400">{profile.phone}</p>
              <p className="mt-2 text-xs text-slate-400">{profile.hasIdPhoto ? `ID photo on file · ${profile.idLast4 || 'saved'}` : 'No ID photo on file yet'}</p>
              {profile.hasIdPhoto && <img src="/api/customer/id-photo" alt="Saved ID" className="mt-3 h-24 w-40 rounded-xl border border-slate-700 object-cover" />}
              <div className="mt-4">
                <CustomerIdPhotoField id="portal-id" onFile={(file) => void uploadPhoto(file)} optional />
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-800 bg-slate-900 p-5 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Counter customer code</p>
              <div className="mt-3 flex justify-center rounded-xl bg-white p-4">
                <QRCodeSVG value={profile.customerCode || profile.id} size={120} includeMargin />
              </div>
              <p className="mt-3 font-mono text-lg font-black text-amber-200">{profile.customerCode}</p>
              <p className="mt-1 text-xs text-slate-400">Show this at the counter for faster lookup.</p>
            </section>

            <form onSubmit={(event) => void saveProfile(event)} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="font-bold">Contact info</h2>
              <div><Label htmlFor="portal-phone">Phone</Label><Input id="portal-phone" name="tel" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
              <div><Label htmlFor="portal-address">Address</Label><Input id="portal-address" name="street-address" autoComplete="street-address" value={address} onChange={(event) => setAddress(event.target.value)} className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
              <Button disabled={saving} className="rounded-xl bg-emerald-600 font-bold text-white">Save contact info</Button>
            </form>
          </div>

          <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="font-bold">Your tickets</h2>
            {tickets.length === 0 ? <p className="text-sm text-slate-400">No tickets yet.</p> : tickets.map((ticket) => (
              <article key={ticket.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-sm font-bold">{ticket.id}</p>
                  <p className="text-xs text-slate-400">{new Date(ticket.createdAt).toLocaleDateString()}</p>
                </div>
                <p className="mt-1 text-xs text-slate-400">{ticket.items.map((item) => `${item.name}${item.weightLbs ? ` · ${item.weightLbs} lb` : ''}`).join(', ') || ticket.ticketType}</p>
                <p className="mt-2 text-sm font-bold text-emerald-300">${ticket.payoutTotal.toFixed(2)} · {ticket.paymentMethod || 'Payment pending'}</p>
              </article>
            ))}
          </section>
        </div>
        <p className="text-center text-xs text-slate-500"><Link to="/inventory" className="underline">Yard inventory</Link></p>
      </div>
    </div>
  );
}
