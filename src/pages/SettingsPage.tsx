import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ScaleConfig, YardSettings } from '@/types/scrap';
import { storageService } from '@/services/storageService';
import { scaleService } from '@/services/scaleService';
import { authService } from '@/services/authService';
import { apiRequest } from '@/services/apiClient';
import { ConnectionStatus, sharedStorage } from '@/services/sharedStorage';
import { Navbar } from '@/components/layout/Navbar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { SCALE_ACCENT_COLORS } from '@/types/scrap';
import { scaleAccent } from '@/components/scale/scaleAccent';
import { NetworkPrinterManager } from '@/components/settings/NetworkPrinterManager';
import { IntakeRequirementsSettings } from '@/components/settings/IntakeRequirementsSettings';
import { CounterSignupQr } from '@/components/customers/CounterSignupQr';
import { PaymentSafeguardsSettings } from '@/components/settings/PaymentSafeguardsSettings';
import { BinDeductionSettings } from '@/components/settings/BinDeductionSettings';
import { GoogleAnalyticsSettings } from '@/components/settings/GoogleAnalyticsSettings';
import {
  PAGE_KEYS,
  PAGE_LABELS,
  type PageKey,
} from '@/utils/pageAccess';
import {
  Settings,
  Save,
  Scale,
  FileText,
  Database,
  RotateCcw,
  Download,
  Upload,
  Server,
  Wifi,
  WifiOff,
  Globe,
  Copy,
  ExternalLink,
  Check,
  Terminal,
  ShieldCheck,
  SearchCheck,
  ImageOff,
  Plus,
  Trash2,
  FlaskConical,
  ScrollText,
  Landmark,
  Eye,
  EyeOff,
  CalendarClock,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import JSZip from 'jszip';

// Finds every /api/uploads/<uuid> reference so the backup can carry the photo
// bytes themselves — otherwise the target server 404s on every snapshot URL.
const UPLOAD_URL_PATTERN = /\/api\/uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})/gi;

interface BackupMediaEntry {
  id: string;
  fileName: string;
  contentType: string;
  contentBase64: string;
}

function collectUploadIds(value: unknown, ids: Set<string>) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(UPLOAD_URL_PATTERN)) ids.add(match[1]);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectUploadIds(item, ids));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectUploadIds(item, ids));
  }
}

interface PhotoAuditResult {
  connectedHost: string;
  connectedDatabase: string;
  referencedCount: number;
  missingCount: number;
  mediaInDatabase: number;
}

export default function SettingsPage({ embedded = false }: { embedded?: boolean }) {
  const [settings, setSettings] = useState<YardSettings>(storageService.getSettings());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(sharedStorage.getStatus());
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isAuditingPhotos, setIsAuditingPhotos] = useState(false);
  const [photoAudit, setPhotoAudit] = useState<PhotoAuditResult | null>(null);
  const [showBankDetails, setShowBankDetails] = useState(false);
  const importFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => sharedStorage.subscribe(setConnectionStatus), []);
  useEffect(() => {
    const id = window.location.hash.replace('#', '');
    if (!id) return;
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 50);
    return () => window.clearTimeout(timer);
  }, []);

  const handleChange = (field: keyof YardSettings, value: any) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
  };

  const bank = settings.bankInfo;
  const handleBankChange = (field: 'bankName' | 'routingNumber' | 'accountNumber' | 'checkStartNumber', value: string) => {
    const next = {
      bankName: bank?.bankName || '',
      routingNumber: bank?.routingNumber || '',
      accountNumber: bank?.accountNumber || '',
      checkStartNumber: bank?.checkStartNumber ?? 1000,
      ...bank,
    };
    if (field === 'checkStartNumber') {
      next.checkStartNumber = Math.max(1, parseInt(value, 10) || 1);
    } else {
      next[field] = value;
    }
    handleChange('bankInfo', next);
  };

  const maskTail = (value: string) => (value ? `••••${value.slice(-4)}` : '—');

  // ── Multi-scale configuration ──────────────────────────────────────────────
  const [scalesVersion, setScalesVersion] = useState(0);
  const [testingScaleId, setTestingScaleId] = useState<string | null>(null);
  const [scaleTests, setScaleTests] = useState<Record<string, { ok: boolean; message: string } | undefined>>({});
  const configuredScales = useMemo(() => scaleService.getScales(), [scalesVersion]);

  const refreshScales = () => setScalesVersion((v) => v + 1);

  const handleTestScale = async (id: string) => {
    setTestingScaleId(id);
    const result = await scaleService.testScale(id);
    setScaleTests((prev) => ({ ...prev, [id]: result }));
    setTestingScaleId(null);
    if (result.ok) {
      toast.success('Scale test passed', { description: result.message });
    } else {
      toast.error('Scale test failed', { description: result.message });
    }
  };

  const handleAddScale = () => {
    const created = scaleService.addScale({
      name: 'Scale ' + (scaleService.getScales().length + 1),
      location: '',
      connectionType: 'SERVER',
      isDefault: scaleService.getScales().length === 0,
    });
    scaleService.setCurrentScale(created.id);
    refreshScales();
    toast.success('Scale added — set its connection parameters below');
  };

  const updateScaleField = (id: string, updates: Partial<ScaleConfig>) => {
    scaleService.updateScale(id, updates);
    refreshScales();
  };

  const handleSelectScale = (id: string) => {
    scaleService.setCurrentScale(id);
    refreshScales();
    toast.success('Active scale switched');
  };

  const handleToggleDefault = (scale: ScaleConfig) => {
    scaleService.getScales().forEach((s) => {
      if (s.id !== scale.id) scaleService.updateScale(s.id, { isDefault: false });
    });
    scaleService.updateScale(scale.id, { isDefault: !scale.isDefault });
    if (!scale.isDefault) scaleService.setCurrentScale(scale.id);
    refreshScales();
    toast.success(scale.isDefault ? 'Default scale cleared' : 'Default scale updated');
  };

  const handleDeleteScale = (scale: ScaleConfig) => {
    if (!confirm('Delete scale "' + (scale.name || 'Unnamed Scale') + '"?')) return;
    scaleService.deleteScale(scale.id);
    refreshScales();
    toast.success('Scale deleted');
  };

  const handleSave = () => {
    storageService.saveSettings(settings);
    toast.success('Yard & system settings updated successfully!');
  };

  const currentDomain = settings.customDomain || 'app.mahaffeysusedparts.com';
  const publicIp = '168.220.187.68';
  const privateIp = '192.168.1.210';

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    toast.success(`Copied ${label} to clipboard!`);
    setTimeout(() => setCopiedField(null), 2500);
  };

  const certbotInstallCmd = `sudo apt update && sudo apt install -y certbot python3-certbot-nginx`;
  const sslCertbotCmd = `sudo certbot --nginx -d ${currentDomain.trim()}`;

  const nginxConfigSnippet = `map $http_upgrade $connection_upgrade {
    default upgrade;
    '' close;
}

server {
    listen 80;
    server_name ${currentDomain.trim()};

    location /api/cameras/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}`;

  const handleExportBackup = async () => {
    setIsExportingBackup(true);
    try {
      const data = {
        metals: storageService.getMetals(),
        metalPriceLayout: storageService.getMetalPriceLayout(),
        carRates: storageService.getCarRates(),
        customers: storageService.getCustomers(),
        tickets: storageService.getTickets(),
        settings: storageService.getSettings(),
        users: authService.getUsers(),
        catCodes: storageService.getCatCodes(),
        containerDrops: storageService.getContainerDrops(),
        cashDrawer: storageService.getCashDrawerLogs(),
        yardBays: storageService.getYardBays(),
        pullParts: storageService.getPullParts(),
        pullVehicles: storageService.getPullYardVehicles(),
        coreReturns: storageService.getCoreReturns(),
        admissionPasses: storageService.getAdmissionPasses(),
        scaleEvents: storageService.getScaleEvents(),
      };

      const zip = new JSZip();
      zip.file('records.json', JSON.stringify(data));
      const ids = new Set<string>();
      collectUploadIds(data, ids);
      const manifest: Array<{ id: string; fileName: string; contentType: string }> = [];
      let failed = 0;
      for (const id of ids) {
        try {
          const response = await fetch(`/api/uploads/${id}`, { credentials: 'include' });
          if (!response.ok) throw new Error(`Upload ${id} returned ${response.status}`);
          const bytes = await response.arrayBuffer();
          if (!bytes.byteLength) throw new Error(`Upload ${id} is empty`);
          const contentType = response.headers.get('content-type') || 'image/jpeg';
          const extension = contentType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
          zip.file(`media/${id}`, bytes);
          manifest.push({ id, fileName: `backup-${id}.${extension}`, contentType });
        } catch {
          failed += 1;
        }
      }
      zip.file('media.json', JSON.stringify(manifest));
      const blob = await zip.generateAsync({ type: 'blob', streamFiles: true });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Mahaffeys_LocalBackup_${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Backup downloaded with ${manifest.length} photo${manifest.length === 1 ? '' : 's'} saved separately`, {
        description: failed > 0 ? `${failed} photo(s) could not be read and were skipped.` : undefined,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to build the backup file');
    } finally {
      setIsExportingBackup(false);
    }
  };

  const importBackupData = async (data: Record<string, unknown>, media: BackupMediaEntry[]) => {
    for (const entry of media) {
      await apiRequest<{ restored: number }>('/api/uploads/import', {
        method: 'POST',
        body: JSON.stringify({ media: [entry] }),
      });
    }
    if (media.length > 0) toast.success(`Restored ${media.length} photo${media.length === 1 ? '' : 's'} to the server`);
    const state: Record<string, unknown> = {
      mahaffeys_metals: data.metals,
      mahaffeys_car_rates: data.carRates,
      mahaffeys_customers: data.customers,
      mahaffeys_tickets: data.tickets,
      mahaffeys_settings: data.settings,
      mahaffeys_cat_codes: data.catCodes,
      mahaffeys_container_drops: data.containerDrops,
      mahaffeys_cash_drawer: data.cashDrawer,
      mahaffeys_yard_bays: data.yardBays,
      mahaffeys_pull_parts: data.pullParts,
      mahaffeys_pull_yard_vehicles: data.pullVehicles,
      mahaffeys_core_returns: data.coreReturns,
      mahaffeys_admission_passes: data.admissionPasses,
      mahaffeys_scale_events: data.scaleEvents,
    };
    if ('metalPriceLayout' in data) state.mahaffeys_metal_price_layout = data.metalPriceLayout;
    await sharedStorage.importState(Object.fromEntries(Object.entries(state).filter(([, value]) => value !== undefined)));
    toast.success('Backup imported into the shared PC database');
    setTimeout(() => window.location.reload(), 800);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void (async () => {
      try {
        const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
        const isZip = file.name.endsWith('.zip') || (head[0] === 0x50 && head[1] === 0x4b);
        if (isZip) {
          const zip = await JSZip.loadAsync(await file.arrayBuffer());
          const recordsFile = zip.file('records.json');
          if (!recordsFile) throw new Error('This backup has no records file');
          const data = JSON.parse(await recordsFile.async('string')) as Record<string, unknown>;
          const manifestFile = zip.file('media.json');
          const manifest = manifestFile ? JSON.parse(await manifestFile.async('string')) as BackupMediaEntry[] : [];
          const media: BackupMediaEntry[] = [];
          for (const item of manifest) {
            const photo = zip.file(`media/${item.id}`);
            if (!photo) continue;
            media.push({ ...item, contentBase64: await photo.async('base64') });
          }
          await importBackupData(data, media);
          return;
        }
        const data = JSON.parse(await file.text()) as Record<string, unknown> & { media?: BackupMediaEntry[] };
        await importBackupData(data, Array.isArray(data.media) ? data.media : []);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to import this backup file');
      }
    })();
  };

  const handleResetData = () => {
    if (confirm('Are you sure you want to reset all yard data back to defaults?')) {
      storageService.resetToDefaults();
      setSettings(storageService.getSettings());
      toast.info('Yard data reset to factory defaults');
    }
  };

  const runPhotoAudit = async () => {
    setIsAuditingPhotos(true);
    try {
      const result = await apiRequest<PhotoAuditResult>('/api/admin/media-audit');
      setPhotoAudit(result);
      if (result.referencedCount === 0) {
        toast.info('No photo references found in the shared records yet');
      } else if (result.missingCount === 0) {
        toast.success(`All ${result.referencedCount} referenced photo(s) are present in this database`);
      } else {
        toast.warning(`${result.missingCount} of ${result.referencedCount} referenced photo(s) are missing from this database`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Photo audit failed');
    } finally {
      setIsAuditingPhotos(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {!embedded && <Navbar />}

      <main className="flex flex-1 max-w-5xl w-full mx-auto flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 [&>*]:order-3">
        <IntakeRequirementsSettings />
        {authService.getCurrentUser()?.role === 'admin' && <PaymentSafeguardsSettings />}
        {authService.getCurrentUser()?.role === 'admin' && <BinDeductionSettings />}
        {authService.getCurrentUser()?.role === 'admin' && <GoogleAnalyticsSettings />}
        
        {/* Hidden File Input for Importing Backup */}
        <input
          type="file"
          ref={importFileInputRef}
          onChange={handleImportBackup}
          accept="application/json,.json,application/zip,.zip"
          className="hidden"
        />

        {/* Header Bar */}
        <div className="!order-none flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-xl min-w-0">
          <div>
            <div className="flex items-center gap-2">
              <Settings className="w-6 h-6 text-emerald-400" />
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Yard & Hardware System Settings
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Configure business profile, domain connection, receipt headers, scale drivers, and backups
            </p>
          </div>

          <Button
            onClick={handleSave}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
          >
            <Save className="w-4 h-4 mr-1.5" /> Save Yard Settings
          </Button>
        </div>

        <CounterSignupQr compact />

        {/* Section 1: Custom Domain & Network Access */}
        <Card className="bg-slate-900 border-2 border-indigo-500/40 text-white shadow-xl overflow-hidden">
          <CardHeader className="py-3 px-4 bg-gradient-to-r from-indigo-950/80 to-slate-950 border-b border-indigo-500/30 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-indigo-400" /> Custom Domain & Public Access Setup
            </CardTitle>
            <Badge className="bg-indigo-500/20 text-indigo-300 border-indigo-500/40 text-[10px]">
              DOMAIN & SSL
            </Badge>
          </CardHeader>

          <CardContent className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="sm:col-span-2">
                <Label className="text-xs font-bold text-slate-200 block mb-1">
                  Custom Domain Name *
                </Label>
                <div className="relative">
                  <Globe className="w-4 h-4 absolute left-3 top-3 text-indigo-400" />
                  <Input
                    value={settings.customDomain || ''}
                    onChange={(e) => handleChange('customDomain', e.target.value)}
                    placeholder="e.g. app.mahaffeysusedparts.com or myyard.com"
                    className="bg-slate-950 border-slate-800 text-indigo-300 font-mono font-bold text-sm pl-9 h-11"
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Enter the full domain name or subdomain pointed to this Linux server.
                </p>
              </div>

              <div className="flex gap-2">
                <a
                  href={`https://${currentDomain}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full"
                >
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-11 border-indigo-500/40 bg-indigo-950/30 hover:bg-indigo-900/50 text-indigo-300 font-bold text-xs gap-1.5"
                  >
                    <ExternalLink className="w-4 h-4" /> Test Domain Link
                  </Button>
                </a>
              </div>
            </div>

            {/* Step-by-Step Domain Connection Guide */}
            <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-4 text-xs">
              <h3 className="font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" /> Steps to Connect Your Domain
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono">
                
                {/* Step 1: DNS Setup */}
                <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-amber-400 font-bold">
                    <span>1. DNS A-Record Configuration</span>
                    <Badge variant="outline" className="text-[9px] border-amber-500/40 text-amber-300">DOMAINS</Badge>
                  </div>
                  <p className="text-[11px] text-slate-300 font-sans">
                    In your domain registrar (GoDaddy, Namecheap, Cloudflare, etc.), add an <strong>A Record</strong>:
                  </p>
                  <div className="p-2 bg-slate-950 rounded border border-slate-800 space-y-0.5 text-[10px] text-slate-200">
                    <p><strong className="text-slate-400">Type:</strong> A</p>
                    <p><strong className="text-slate-400">Host / Name:</strong> {currentDomain.split('.')[0] || 'app'}</p>
                    <p><strong className="text-slate-400">Public WAN IP:</strong> {publicIp}</p>
                    <p><strong className="text-slate-400">Private LAN IP:</strong> {privateIp}</p>
                  </div>
                </div>

                {/* Step 2: SSL Certbot Command */}
                <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-emerald-400 font-bold">
                    <span>2. Install Certbot & Request SSL</span>
                    <Badge variant="outline" className="text-[9px] border-emerald-500/40 text-emerald-300">LET'S ENCRYPT</Badge>
                  </div>
                  <p className="text-[11px] text-slate-300 font-sans">
                    Run these commands in terminal to install Certbot & enable HTTPS:
                  </p>
                  
                  <div className="space-y-1">
                    <div className="p-2 bg-slate-950 rounded border border-slate-800 flex items-center justify-between text-[10px] text-sky-300 font-mono overflow-x-auto">
                      <span>{certbotInstallCmd}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => copyToClipboard(certbotInstallCmd, 'Install Certbot Command')}
                        className="h-6 px-2 text-[10px] text-slate-400 hover:text-white shrink-0 ml-2"
                      >
                        {copiedField === 'Install Certbot Command' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </Button>
                    </div>

                    <div className="p-2 bg-slate-950 rounded border border-slate-800 flex items-center justify-between text-[10px] text-emerald-300 font-mono overflow-x-auto">
                      <span>{sslCertbotCmd}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => copyToClipboard(sslCertbotCmd, 'Certbot SSL Command')}
                        className="h-6 px-2 text-[10px] text-slate-400 hover:text-white shrink-0 ml-2"
                      >
                        {copiedField === 'Certbot SSL Command' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </Button>
                    </div>
                  </div>
                </div>

              </div>

              {/* Nginx Config Snippet Accordion / Snippet */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-300 flex items-center gap-1.5 font-sans">
                    <Terminal className="w-3.5 h-3.5 text-sky-400" /> Generated Nginx Reverse Proxy Config (/etc/nginx/sites-available/mahaffeys):
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => copyToClipboard(nginxConfigSnippet, 'Nginx Config')}
                    className="h-7 text-xs text-indigo-300 hover:text-white gap-1"
                  >
                    {copiedField === 'Nginx Config' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy Nginx Config
                  </Button>
                </div>
                <pre className="p-3 bg-slate-900 rounded-xl border border-slate-800 text-[11px] text-sky-300 font-mono overflow-x-auto">
                  {nginxConfigSnippet}
                </pre>
              </div>

            </div>
          </CardContent>
        </Card>

        {/* Section 2: Business Profile */}
        <Card id="yard-name" className="!order-1 scroll-mt-24 bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" /> Yard Business Information
            </CardTitle>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-xs text-slate-300">Recycling Yard Business Name</Label>
                <Input
                  value={settings.yardName}
                  onChange={(e) => handleChange('yardName', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">State Recycler License #</Label>
                <Input
                  value={settings.licenseNumber}
                  onChange={(e) => handleChange('licenseNumber', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Physical Address</Label>
                <Input
                  value={settings.address}
                  onChange={(e) => handleChange('address', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">City, State Zip</Label>
                <Input
                  value={settings.cityStateZip}
                  onChange={(e) => handleChange('cityStateZip', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Scale Desk Phone</Label>
                <Input
                  value={settings.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Operator Station ID</Label>
                <Input
                  value={settings.operatorName}
                  onChange={(e) => handleChange('operatorName', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Public Yard Hours</Label>
                <Input
                  value={settings.publicHours || ''}
                  onChange={(e) => handleChange('publicHours', e.target.value)}
                  placeholder="Monday–Saturday, 8:00 AM–5:00 PM"
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Public Admission Fee ($)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={settings.admissionFeeUsd || 0}
                  onChange={(e) => handleChange('admissionFeeUsd', Math.max(0, Number(e.target.value) || 0))}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="text-xs text-slate-300">Public Safety Requirements</Label>
                <Textarea
                  value={settings.safetyRequirements || ''}
                  onChange={(e) => handleChange('safetyRequirements', e.target.value)}
                  rows={2}
                  placeholder="Required protective equipment and prohibited tools"
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>
            </div>

            {/* Receipt text */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
              <div>
                <Label className="text-xs text-slate-300">Printed Voucher Top Header Notice</Label>
                <Textarea
                  value={settings.receiptHeader}
                  onChange={(e) => handleChange('receiptHeader', e.target.value)}
                  rows={2}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Printed Voucher Bottom Footer Notice</Label>
                <Textarea
                  value={settings.receiptFooter}
                  onChange={(e) => handleChange('receiptFooter', e.target.value)}
                  rows={2}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200 sm:col-span-2">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-emerald-500" checked={settings.printWeightTicketYardCopy !== false} onChange={(event) => handleChange('printWeightTicketYardCopy', event.target.checked)} />
                <span><b>Print a yard copy of each weight ticket.</b> The driver still gets a customer copy. Turn this off to print only one page. The saved ticket stays in Weight Tickets either way.</span>
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Section 2.5: Check & Payout Printing */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-400" /> Check &amp; Payout Printing
            </CardTitle>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowBankDetails((s) => !s)}
              className="h-7 gap-1.5 text-[11px] font-semibold text-slate-300 hover:text-white"
            >
              {showBankDetails ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showBankDetails ? 'Hide Numbers' : 'Reveal Numbers'}
            </Button>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Used by voucher-check printing on the Tickets page. Numbers stay masked everywhere except
              this admin screen and the printed check itself.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-xs text-slate-300">Bank Name</Label>
                <Input
                  value={bank?.bankName || ''}
                  onChange={(e) => handleBankChange('bankName', e.target.value)}
                  placeholder="First National Yard Bank"
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Routing Number (ABA)</Label>
                <Input
                  type={showBankDetails ? 'text' : 'password'}
                  inputMode="numeric"
                  value={bank?.routingNumber || ''}
                  onChange={(e) => handleBankChange('routingNumber', e.target.value.replace(/\D/g, '').slice(0, 9))}
                  placeholder="061000104"
                  className="bg-slate-950 border-slate-800 text-white font-mono text-xs mt-1 tracking-widest"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">Account Number</Label>
                <Input
                  type={showBankDetails ? 'text' : 'password'}
                  inputMode="numeric"
                  value={bank?.accountNumber || ''}
                  onChange={(e) => handleBankChange('accountNumber', e.target.value.slice(0, 17))}
                  placeholder="000123456789"
                  className="bg-slate-950 border-slate-800 text-white font-mono text-xs mt-1 tracking-widest"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">First Check Number</Label>
                <Input
                  type="number"
                  min={1}
                  value={bank?.checkStartNumber ?? 1000}
                  onChange={(e) => handleBankChange('checkStartNumber', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white font-mono text-xs mt-1"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Sequential numbering continues from every check already stamped on tickets.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-400 space-y-1">
              <div className="flex justify-between">
                <span>Routing on file:</span>
                <span className={showBankDetails ? 'text-emerald-400' : 'text-slate-300'}>
                  {showBankDetails ? bank?.routingNumber || '—' : maskTail(bank?.routingNumber || '')}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Account on file:</span>
                <span className={showBankDetails ? 'text-emerald-400' : 'text-slate-300'}>
                  {showBankDetails ? bank?.accountNumber || '—' : maskTail(bank?.accountNumber || '')}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <NetworkPrinterManager />

        {/* Section 2.6: Compliance Automation (NMVTIS cadence + crush hold) */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-400" /> Compliance Automation — NMVTIS Cadence &amp; Crush Hold
            </CardTitle>
          </CardHeader>

          <CardContent className="p-4 space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-bold text-white">NMVTIS reporting cadence</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-[11px] text-slate-400">Report due day of month (1–28)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={28}
                    value={settings.nmvtisReportingDayOfMonth ?? 1}
                    onChange={(e) => handleChange('nmvtisReportingDayOfMonth', Math.min(28, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                    className="bg-slate-950 border-slate-800 text-white font-mono text-xs mt-1 h-9"
                  />
                </div>
                <div>
                  <Label className="text-[11px] text-slate-400">Cadence (months between batches)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={12}
                    value={settings.nmvtisCadenceMonths ?? 1}
                    onChange={(e) => handleChange('nmvtisCadenceMonths', Math.min(12, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                    className="bg-slate-950 border-slate-800 text-white font-mono text-xs mt-1 h-9"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500">
                Amber banners appear on the Dashboard and Compliance hub when a batch is due within 7 days; they turn
                rose once overdue.
              </p>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-800">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-white">Title / crush hold</p>
                  <p className="text-[10px] text-slate-400 mt-0.5 max-w-md leading-relaxed">
                    Vehicles salvaged at intake cannot be crushed for this many days. Overriding early requires an
                    admin reason. <span className="text-amber-400">Check your state's requirement</span> — defaults
                    are not legal advice.
                  </p>
                </div>
                <Switch
                  checked={settings.crushHoldEnabled !== false}
                  onCheckedChange={(checked) => handleChange('crushHoldEnabled', checked)}
                  aria-label="Toggle crush hold"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-amber-400" /> Hold length (days)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    disabled={settings.crushHoldEnabled === false}
                    value={settings.crushHoldDays ?? 30}
                    onChange={(e) => handleChange('crushHoldDays', Math.min(365, Math.max(1, parseInt(e.target.value, 10) || 30)))}
                    className="bg-slate-950 border-slate-800 text-white font-mono text-xs mt-1 h-9 disabled:opacity-50"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Stamped on new intakes; legacy vehicles backfill from their set-in-yard date.
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 3.5: Role Page Access (Admin-only) */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> Role Page Access
            </CardTitle>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Admins can override which pages each role can open. Pricing stays available to every employee, including when a custom list is already saved. Other saved pages are left as they are. Admins always have access to everything and cannot be locked out.
            </p>

            <div className="space-y-3">
              {(['admin', 'yard_manager', 'scale_operator', 'yard_employee'] as const).map((role) => {
                const current = settings.rolePageAccess?.[role] || [];
                const allPages = PAGE_KEYS.filter((key) => {
                  if (role === 'admin') return true;
                  if (role === 'yard_manager') return true;
                  if (role === 'scale_operator') return ['dashboard', 'office-tv', 'intake', 'bin-inspection', 'bins', 'scale-log', 'tickets', 'cash-drawer', 'customers', 'leads', 'cameras', 'learn', 'pricing'].includes(key);
                  if (role === 'yard_employee') return ['dashboard', 'office-tv', 'bin-inspection', 'bins', 'yard-map', 'pull-a-part', 'containers', 'public-inventory', 'leads', 'learn', 'pricing'].includes(key);
                  return false;
                });
                const selectedCount = allPages.filter((page) => page === 'pricing' || current.includes(page)).length;
                return (
                  <div key={role} className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-white capitalize">{role.replace('_', ' ')}</p>
                      <Badge variant="outline" className="text-[10px] border-slate-700 text-slate-400">
                        {selectedCount} page{selectedCount !== 1 ? 's' : ''} selected
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {allPages.map((page) => {
                        const locked = page === 'pricing';
                        const isSelected = locked || current.includes(page);
                        return (
                          <button
                            key={page}
                            type="button"
                            aria-pressed={isSelected}
                            title={locked ? 'Every employee can view Pricing' : undefined}
                            onClick={() => {
                              if (locked) return;
                              const next = isSelected
                                ? current.filter((p) => p !== page)
                                : [...current, page];
                              handleChange('rolePageAccess', { ...settings.rolePageAccess, [role]: next });
                            }}
                            className={`p-2 rounded-lg border text-[10px] font-medium transition-all ${isSelected
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-300'
                              } ${locked ? 'cursor-default' : ''}`}
                          >
                            {PAGE_LABELS[page]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-[10px] text-slate-500 pt-2 border-t border-slate-800">
              Role page access is used by the Navbar to hide links a role cannot open, and by ProtectedRoute to
              deny access with a friendly screen when a user tries to open a page they lack permission for.
            </p>
          </CardContent>
        </Card>

        {/* Section 3: Scale Communication */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-400" /> Scale Hardware Communication
            </CardTitle>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label className="text-xs text-slate-300">Default Weight Unit</Label>
                <Select
                  value={settings.defaultWeightUnit}
                  onValueChange={(val) => handleChange('defaultWeightUnit', val)}
                >
                  <SelectTrigger className="bg-slate-950 border-slate-800 text-white text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-900 border-slate-800 text-white text-xs">
                    <SelectItem value="LBS">Pounds (LBS)</SelectItem>
                    <SelectItem value="KG">Kilograms (KG)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs text-slate-300">Serial COM Baud Rate</Label>
                <Input
                  type="number"
                  value={settings.serialBaudRate}
                  onChange={(e) => handleChange('serialBaudRate', parseInt(e.target.value) || 9600)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-300">WebSocket Network Feed URL</Label>
                <Input
                  value={settings.webSocketUrl}
                  onChange={(e) => handleChange('webSocketUrl', e.target.value)}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 3.5: Scale Configuration */}
        <Card id="scales" className="!order-2 scroll-mt-24 bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-400" /> Scales
            </CardTitle>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Configured Scales</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Add every platform in the yard, then choose which one the dashboard and intake station subscribe to.
                </p>
              </div>
              <Button
                size="sm"
                onClick={handleAddScale}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add New Scale
              </Button>
            </div>

            {configuredScales.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950 py-8 text-center text-xs text-slate-400">
                No scales configured yet — add your first platform to enable multi-scale switching.
              </div>
            )}

            <div className="space-y-4">
              {configuredScales.map((scale) => (
                <div key={scale.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        <Scale className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          {scale.name || 'Unnamed Scale'}
                          {scale.id === scaleService.getCurrentScaleId() && (
                            <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-mono">ACTIVE</Badge>
                          )}
                          {scale.isDefault && (
                            <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-mono">DEFAULT</Badge>
                          )}
                          {scale.weighingMode === 'SINGLE_WEIGHT' && (
                            <Badge className="bg-violet-500/20 text-violet-300 border border-violet-500/40 text-[9px] font-mono">SMALL LOAD</Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {scale.location || 'No location set'} · {scale.connectionType}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleTestScale(scale.id)}
                        disabled={testingScaleId === scale.id}
                        className="h-7 gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 hover:bg-sky-950"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        {testingScaleId === scale.id ? 'Testing…' : 'Test'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleSelectScale(scale.id)}
                        className="h-7 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 hover:bg-emerald-950"
                      >
                        Use This Scale
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleToggleDefault(scale)}
                        className="h-7 text-[11px] font-semibold text-amber-400 hover:text-amber-300 hover:bg-amber-950"
                      >
                        {scale.isDefault ? 'Unset Default' : 'Make Default'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteScale(scale)}
                        className="h-7 text-[11px] text-red-400 hover:text-red-300 hover:bg-red-950"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-800">
                    <div>
                      <Label className="text-[11px] text-slate-400">Scale Name</Label>
                      <Input
                        value={scale.name}
                        onChange={(e) => updateScaleField(scale.id, { name: e.target.value })}
                        className="bg-slate-900 border-slate-800 text-white text-xs mt-1 h-9"
                      />
                    </div>

                    <div>
                      <Label className="text-[11px] text-slate-400">Location</Label>
                      <Input
                        value={scale.location}
                        onChange={(e) => updateScaleField(scale.id, { location: e.target.value })}
                        placeholder="e.g. Receiving Dock"
                        className="bg-slate-900 border-slate-800 text-white text-xs mt-1 h-9"
                      />
                    </div>

                    <div>
                      <Label className="text-[11px] text-slate-400">Scale Purpose / Type</Label>
                      <Select
                        value={scale.weighingMode ?? 'VEHICLE_IN_OUT'}
                        onValueChange={(val) => updateScaleField(scale.id, { weighingMode: val as ScaleConfig['weighingMode'] })}
                      >
                        <SelectTrigger className="bg-slate-900 border-slate-800 text-white text-xs mt-1 h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-900 border-slate-800 text-white text-xs">
                          <SelectItem value="VEHICLE_IN_OUT">Vehicle / two-weight platform</SelectItem>
                          <SelectItem value="SINGLE_WEIGHT">Small-load / single-weight scale</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="mt-1 text-[10px] text-slate-300">Legacy scale purpose. Operators explicitly select their weighing type before capture.</p>
                      <Label className="mt-3 block text-[11px] text-slate-300">Compatible buying modes</Label>
                      <Select value={scale.supportedWeighingTypes?.includes('PLATFORM') && scale.supportedWeighingTypes?.includes('VEHICLE_IN_OUT') ? 'BOTH' : (scale.supportedWeighingTypes ?? [scale.weighingMode === 'SINGLE_WEIGHT' ? 'PLATFORM' : 'VEHICLE_IN_OUT'])[0]}
                        onValueChange={(value) => updateScaleField(scale.id, { supportedWeighingTypes: value === 'BOTH' ? ['PLATFORM', 'VEHICLE_IN_OUT'] : [value as 'PLATFORM' | 'VEHICLE_IN_OUT'] })}>
                        <SelectTrigger className="mt-1 h-10 rounded-xl border-slate-700 bg-slate-900 text-xs text-white"><SelectValue /></SelectTrigger>
                        <SelectContent className="border-slate-700 bg-slate-900 text-white">
                          <SelectItem value="PLATFORM">Platform batches only</SelectItem>
                          <SelectItem value="VEHICLE_IN_OUT">Whole-vehicle IN/OUT only</SelectItem>
                          <SelectItem value="BOTH">Platform batches and whole-vehicle IN/OUT</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="mt-1 text-[10px] text-amber-200">Select only methods suitable for this installation. Split commercial completion remains disabled; this setting is not certification.</p>
                    </div>

                    <div>
                      <Label className="text-[11px] text-slate-400">Connection Type</Label>
                      <Select
                        value={scale.connectionType}
                        onValueChange={(val) => updateScaleField(scale.id, { connectionType: val as ScaleConfig['connectionType'] })}
                      >
                        <SelectTrigger className="bg-slate-900 border-slate-800 text-white text-xs mt-1 h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-900 border-slate-800 text-white text-xs">
                          <SelectItem value="SERVER">Server</SelectItem>
                          <SelectItem value="WEB_SERIAL">Web Serial</SelectItem>
                          <SelectItem value="WEBSOCKET">WebSocket</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="text-[11px] text-slate-400">Serial Port / Baud</Label>
                      <div className="flex gap-2 mt-1">
                        <Input
                          value={scale.portName || ''}
                          onChange={(e) => updateScaleField(scale.id, { portName: e.target.value || undefined })}
                          placeholder="COM3"
                          className="bg-slate-900 border-slate-800 text-white text-xs h-9"
                        />
                        <Input
                          type="number"
                          value={scale.baudRate ?? ''}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            updateScaleField(scale.id, { baudRate: Number.isNaN(val) ? undefined : val });
                          }}
                          placeholder="9600"
                          className="bg-slate-900 border-slate-800 text-white text-xs h-9 w-24"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2 lg:col-span-4">
                      <Label className="text-[11px] text-slate-400">WebSocket Feed URL (optional)</Label>
                      <Input
                        value={scale.webSocketUrl || ''}
                        onChange={(e) => updateScaleField(scale.id, { webSocketUrl: e.target.value || undefined })}
                        placeholder="ws://192.168.1.50:8080/scale"
                        className="bg-slate-900 border-slate-800 text-white text-xs mt-1 h-9"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-4">
                      <Label className="text-[11px] text-slate-400">Accent Color — tags this platform in readouts &amp; the journal</Label>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        {SCALE_ACCENT_COLORS.map((color) => {
                          const isSelected = (scale.accentColor ?? 'emerald') === color;
                          return (
                            <button
                              key={color}
                              type="button"
                              onClick={() => updateScaleField(scale.id, { accentColor: color })}
                              aria-label={`Set accent color ${color}`}
                              className={`h-8 w-8 rounded-lg border border-slate-700 transition-all ${scaleAccent(color).swatch} ${
                                isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950' : 'opacity-50 hover:opacity-90'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {scaleTests[scale.id] && (
                    <p className={`text-[11px] font-mono ${scaleTests[scale.id]!.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                      ● Last test {scaleTests[scale.id]!.ok ? 'passed' : 'failed'} — {scaleTests[scale.id]!.message}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Section 3.6: Weight Activity Journal */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-rose-400" /> Scale activity
            </CardTitle>
            <Link to="/scale-log">
              <Button variant="outline" size="sm" className="border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs">
                Open the Journal
              </Button>
            </Link>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-white">Log every load that crosses a platform</p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  Automatically records one journal entry whenever settled weight goes on or comes off any scale — no
                  ticket required. The journal keeps the most recent 500 events and is included in JSON backups.
                </p>
              </div>
              <Switch
                checked={settings.scaleEventLoggingEnabled !== false}
                onCheckedChange={(checked) => handleChange('scaleEventLoggingEnabled', checked)}
                aria-label="Toggle weight activity journal"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-800">
              <div>
                <Label className="text-[11px] text-slate-400">Detection Threshold (LBS)</Label>
                <Input
                  type="number"
                  min={1}
                  value={settings.scaleEventThresholdLbs ?? 20}
                  onChange={(e) => handleChange('scaleEventThresholdLbs', Math.max(1, parseInt(e.target.value, 10) || 20))}
                  className="bg-slate-950 border-slate-800 text-white text-xs mt-1 h-9"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  A settled change of at least this many pounds is logged as one event; smaller drift is ignored.
                </p>
              </div>
              <div className="flex items-end">
                <p className="text-[10px] text-slate-500 font-mono pb-1">
                  Journal settings apply once "Save Yard Settings" is clicked.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 4: Data Management */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
            <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-400" /> PC-Hosted Database Management
              </span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] ${connectionStatus === 'connected' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-red-500/30 bg-red-500/10 text-red-300'}`}>
                {connectionStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {connectionStatus === 'connected' ? 'DATABASE CONNECTED' : connectionStatus.toUpperCase()}
              </span>
            </CardTitle>
          </CardHeader>

          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs text-slate-400">
              <Server className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
              <div>
                <p className="font-semibold text-slate-200">Shared records are stored on your Linux PC ({privateIp}).</p>
                <p className="mt-1">JSON imports migrate yard records only. User passwords remain protected and must be created through secure account registration.</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                onClick={handleExportBackup}
                disabled={isExportingBackup}
                variant="outline"
                className="bg-slate-800 border-slate-700 hover:bg-slate-700 text-emerald-400 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                {isExportingBackup ? 'Saving photos…' : 'Download backup'}
              </Button>

              <Button
                onClick={() => importFileInputRef.current?.click()}
                variant="outline"
                className="bg-slate-800 border-slate-700 hover:bg-slate-700 text-sky-400 text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5" /> Import backup
              </Button>

              <Button
                onClick={runPhotoAudit}
                disabled={isAuditingPhotos}
                variant="outline"
                className="bg-slate-800 border-slate-700 hover:bg-slate-700 text-amber-400 text-xs font-semibold"
              >
                <SearchCheck className="w-3.5 h-3.5 mr-1.5" />
                {isAuditingPhotos ? 'Auditing…' : 'Audit Photos'}
              </Button>

              <Button
                onClick={handleResetData}
                variant="outline"
                className="bg-slate-800 border-slate-700 hover:bg-red-900/50 text-red-400 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" /> Factory Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Photo audit results */}
        {photoAudit && (
          <Card className={`text-white shadow-lg border ${photoAudit.missingCount > 0 ? 'border-amber-500/40 bg-slate-900' : 'border-emerald-500/40 bg-slate-900'}`}>
            <CardHeader className="py-3 px-4 bg-slate-950/60 border-b border-slate-800">
              <CardTitle className="text-sm font-bold tracking-wide uppercase text-slate-300 flex items-center gap-2">
                <ImageOff className={`w-4 h-4 ${photoAudit.missingCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`} />
                Photo Snapshot Audit
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-slate-400">Server connected to:</span>
                <span className="font-bold text-white">{photoAudit.connectedHost} / {photoAudit.connectedDatabase}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Photos stored in this database:</span>
                <span className="font-bold text-white">{photoAudit.mediaInDatabase.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Photos referenced by records:</span>
                <span className="font-bold text-white">{photoAudit.referencedCount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Referenced photos missing here:</span>
                <span className={`font-bold ${photoAudit.missingCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {photoAudit.missingCount.toLocaleString()}
                </span>
              </div>
              {photoAudit.missingCount > 0 && (
                <p className="pt-2 border-t border-slate-800 font-sans leading-relaxed text-slate-400">
                  Yard records sync between databases, but photo bytes only exist in the
                  <strong className="text-slate-200"> media_uploads table of the database shown above</strong>.
                  Missing photos here means they were captured while the server was connected to a different
                  database (or this one was reset). If another deployment still has them, download a JSON backup
                  from that deployment — backups now embed photos — and import it here to restore them.
                </p>
              )}
            </CardContent>
          </Card>
        )}

      </main>
    </div>
  );
}