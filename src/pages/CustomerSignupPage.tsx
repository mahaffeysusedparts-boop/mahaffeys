import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { compressLicenseImage } from '@/services/mediaService';
import { analyzeDriverLicenseImage } from '@/services/aiVisionService';
import { customerPortalService } from '@/services/customerPortalService';
import { CustomerIdPhotoField } from '@/components/customers/CustomerIdPhotoField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Scale } from 'lucide-react';
import { toast } from 'sonner';

export default function CustomerSignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState(params.get('phone') || '');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [idState, setIdState] = useState('');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressLicenseImage(file);
      setPhoto(compressed);
      setReading(true);
      void analyzeDriverLicenseImage(compressed).then((result) => {
        if (result.fullName && !fullName.trim()) setFullName(result.fullName);
        if (result.address && !address.trim()) setAddress(result.address);
        if (result.idNumber && !idNumber.trim()) setIdNumber(result.idNumber);
        if (result.idState && !idState.trim()) setIdState(result.idState);
      }).catch(() => undefined).finally(() => setReading(false));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to read that photo');
    }
  };

  const checkPhone = async () => {
    if (phone.replace(/\D/g, '').length < 10) return;
    try {
      const result = await customerPortalService.accountStatus(phone);
      if (result.status === 'ready') {
        toast.message('This profile is already claimed. Please log in.');
        navigate('/customer/login');
        return;
      }
      setClaiming(result.status === 'needs_password');
    } catch {
      setClaiming(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!photo && !claiming) {
      toast.error('Upload or take a photo of the front of your ID');
      return;
    }
    setBusy(true);
    try {
      if (claiming) {
        await customerPortalService.claim(phone, password);
        toast.success('Profile claimed. Your counter tickets are ready.');
      } else {
        await customerPortalService.signup({ fullName, phone, address, password, idPhotoDataUrl: photo, idNumber, idState });
        toast.success('Account created');
      }
      navigate('/customer/portal', { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create the account';
      if (message.includes('Set your password') || message.includes('already exists') || message.includes('claim')) {
        setClaiming(true);
      }
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 pb-4 pt-[calc(1rem+var(--app-safe-area-top))] text-slate-100 md:pb-6 md:pt-[calc(1.5rem+var(--app-safe-area-top))]">
      <div className="mx-auto w-full max-w-md space-y-3 md:max-w-lg">
        <div className="text-center">
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600"><Scale className="h-5 w-5" /></div>
          <h1 className="text-2xl font-black">Create your yard account</h1>
          <p className="mt-2 text-sm text-slate-400">Mahaffey’s Used Cars & Parts · register from your phone or computer before you reach the counter.</p>
          {claiming && <p className="mt-3 rounded-xl border border-amber-700 bg-amber-950/50 px-3 py-2 text-sm text-amber-100">We found your yard profile — set a password to claim it.</p>}
        </div>
        <p className="rounded-2xl border border-emerald-800 bg-emerald-950/40 px-4 py-3 text-center text-sm text-emerald-100">
          Been to the yard before? <Link to="/customer/claim" className="font-semibold text-emerald-300 underline">Claim your profile</Link>
        </p>
        <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl md:p-6">
          <div><Label htmlFor="signup-name">Full name</Label><Input id="signup-name" name="name" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} required className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" /></div>
          <div><Label htmlFor="signup-phone">Phone number</Label><Input id="signup-phone" name="tel" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => { setPhone(event.target.value); setClaiming(false); }} onBlur={() => void checkPhone()} required className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" /></div>
          <div><Label htmlFor="signup-address">Address</Label><Input id="signup-address" name="street-address" autoComplete="street-address" value={address} onChange={(event) => setAddress(event.target.value)} required className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" /></div>
          <div><Label htmlFor="signup-password">Password</Label><Input id="signup-password" name="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" /></div>
          <CustomerIdPhotoField id="signup-id" preview={photo} optional={claiming} onFile={(file) => void onPhoto(file)} />
          {reading && <p className="text-xs text-slate-400">Reading the ID in the background. You can still submit now.</p>}
          <Button disabled={busy} className="h-11 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} {claiming ? 'Claim profile and sign in' : 'Create account'}
          </Button>
        </form>
        <p className="text-center text-sm text-slate-400">Already registered? <Link to="/customer/login" className="font-semibold text-emerald-300">Log in</Link></p>
      </div>
    </div>
  );
}
