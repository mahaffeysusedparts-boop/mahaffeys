import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { customerPortalService } from '@/services/customerPortalService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Scale } from 'lucide-react';
import { toast } from 'sonner';

type ClaimStep = 'phone' | 'password' | 'ready' | 'missing';

export default function CustomerClaimPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [phone, setPhone] = useState(params.get('phone') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [step, setStep] = useState<ClaimStep>('phone');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void customerPortalService.session().then((result) => {
      if (result.profile) navigate('/customer/portal', { replace: true });
    }).catch(() => undefined);
  }, [navigate]);

  const lookup = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (phone.replace(/\D/g, '').length < 10) {
      toast.error('Enter the phone number you gave at the counter');
      return;
    }
    setBusy(true);
    try {
      const result = await customerPortalService.accountStatus(phone);
      if (result.status === 'needs_password') setStep('password');
      else if (result.status === 'ready') setStep('ready');
      else setStep('missing');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to check that phone number');
    } finally {
      setBusy(false);
    }
  };

  const claim = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (password !== confirm) {
      toast.error('Passwords do not match');
      return;
    }
    setBusy(true);
    try {
      await customerPortalService.claim(phone, password);
      toast.success('Profile claimed. Your counter tickets are ready.');
      navigate('/customer/portal', { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to claim this profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 pb-8 pt-[calc(2rem+var(--app-safe-area-top))] text-slate-100">
      <div className="mx-auto w-full max-w-md space-y-6 md:max-w-lg">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600"><Scale className="h-6 w-6" /></div>
          <h1 className="text-2xl font-black">Claim your profile</h1>
          <p className="mt-2 text-sm text-slate-400">Been to the yard before? Enter the phone number you gave at the counter.</p>
        </div>

        {step === 'phone' && (
          <form onSubmit={(event) => void lookup(event)} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
            <div>
              <Label htmlFor="claim-phone">Phone number</Label>
              <Input id="claim-phone" name="tel" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required className="mt-1 h-12 border-slate-800 bg-slate-950 text-white" />
            </div>
            <Button disabled={busy} className="h-12 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Find my profile
            </Button>
          </form>
        )}

        {step === 'password' && (
          <form onSubmit={(event) => void claim(event)} className="space-y-4 rounded-2xl border border-emerald-800 bg-slate-900 p-5 shadow-xl">
            <p className="rounded-xl border border-emerald-700 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100">We found your yard profile — set a password to claim it.</p>
            <div>
              <Label htmlFor="claim-password">Create a password</Label>
              <Input id="claim-password" name="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} className="mt-1 h-12 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div>
              <Label htmlFor="claim-confirm">Confirm password</Label>
              <Input id="claim-confirm" name="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required minLength={8} className="mt-1 h-12 border-slate-800 bg-slate-950 text-white" />
            </div>
            <Button disabled={busy} className="h-12 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Claim profile and sign in
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep('phone')} className="w-full text-slate-300">Use a different phone</Button>
          </form>
        )}

        {step === 'ready' && (
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-center shadow-xl">
            <p className="text-sm text-slate-200">This profile is already claimed. Log in with your password.</p>
            <Button asChild className="h-12 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
              <Link to="/customer/login">Log in</Link>
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep('phone')} className="w-full text-slate-300">Use a different phone</Button>
          </div>
        )}

        {step === 'missing' && (
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-center shadow-xl">
            <p className="text-sm text-slate-200">No yard profile matched that phone number.</p>
            <Button asChild className="h-12 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
              <Link to={`/customer/signup?phone=${encodeURIComponent(phone)}`}>Create a new account</Link>
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep('phone')} className="w-full text-slate-300">Try another phone</Button>
          </div>
        )}

        <p className="text-center text-sm text-slate-400">
          Already claimed? <Link to="/customer/login" className="font-semibold text-emerald-300">Log in</Link>
          {' · '}
          New here? <Link to="/customer/signup" className="font-semibold text-emerald-300">Create an account</Link>
        </p>
      </div>
    </div>
  );
}
