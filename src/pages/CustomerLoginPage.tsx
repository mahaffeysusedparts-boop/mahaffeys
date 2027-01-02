import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { customerPortalService } from '@/services/customerPortalService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Scale } from 'lucide-react';
import { toast } from 'sonner';

export default function CustomerLoginPage() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);

  useEffect(() => {
    void customerPortalService.session().then((result) => {
      if (result.profile) navigate('/customer/portal', { replace: true });
    }).catch(() => undefined);
  }, [navigate]);

  const checkPhone = async () => {
    if (phone.replace(/\D/g, '').length < 10) return;
    try {
      const result = await customerPortalService.accountStatus(phone);
      setNeedsPassword(result.status === 'needs_password');
    } catch {
      setNeedsPassword(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (needsPassword) {
        await customerPortalService.claim(phone, password);
        toast.success('Profile claimed. Your counter tickets are ready.');
      } else {
        try {
          await customerPortalService.login(phone, password);
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          if (message.includes('Set your password') || message.includes('claim')) {
            setNeedsPassword(true);
            toast.message('We found your yard profile — set a password to claim it.');
            return;
          }
          throw error;
        }
      }
      navigate('/customer/portal', { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to log in');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 pb-8 pt-[calc(2rem+var(--app-safe-area-top))] text-slate-100">
      <div className="mx-auto w-full max-w-md space-y-6 md:max-w-lg">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600"><Scale className="h-6 w-6" /></div>
          <h1 className="text-2xl font-black">Customer login</h1>
          <p className="mt-2 text-sm text-slate-400">See your tickets and show your counter code.</p>
        </div>
        <p className="rounded-2xl border border-emerald-800 bg-emerald-950/40 px-4 py-3 text-center text-sm text-emerald-100">
          Been to the yard before? <Link to="/customer/claim" className="font-semibold text-emerald-300 underline">Claim your profile</Link>
        </p>
        <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
          <div>
            <Label htmlFor="login-phone">Phone number</Label>
            <Input id="login-phone" name="tel" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => { setPhone(event.target.value); setNeedsPassword(false); }} onBlur={() => void checkPhone()} required className="mt-1 h-12 border-slate-800 bg-slate-950 text-white" />
          </div>
          {needsPassword && <p className="rounded-xl border border-amber-700 bg-amber-950/50 px-3 py-2 text-sm text-amber-100">We found your yard profile — set a password to claim it.</p>}
          <div>
            <Label htmlFor="login-password">{needsPassword ? 'Create a password' : 'Password'}</Label>
            <Input id="login-password" name={needsPassword ? 'new-password' : 'current-password'} type="password" autoComplete={needsPassword ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={needsPassword ? 8 : undefined} className="mt-1 h-12 border-slate-800 bg-slate-950 text-white" />
          </div>
          <Button disabled={busy} className="h-12 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} {needsPassword ? 'Claim profile and sign in' : 'Log in'}
          </Button>
        </form>
        <p className="text-center text-sm text-slate-400">New here? <Link to="/customer/signup" className="font-semibold text-emerald-300">Create an account</Link></p>
      </div>
    </div>
  );
}
