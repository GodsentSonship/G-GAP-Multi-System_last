import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  LogOut,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';

const GHANA_REGIONS = [
  'Ahafo',
  'Ashanti',
  'Bono',
  'Bono East',
  'Central',
  'Eastern',
  'Greater Accra',
  'North East',
  'Northern',
  'Oti',
  'Savannah',
  'Upper East',
  'Upper West',
  'Volta',
  'Western',
  'Western North',
];

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function compressPassportImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      reject(new Error('Please upload a PNG, JPG, or WEBP passport picture.'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('Image file is too large. Choose an image under 8 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('The selected file is not a valid image.'));
      img.onload = () => {
        const maxSide = 480;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/jpeg', 0.86);
        resolve(out);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function SectionHeading({
  number,
  title,
  subtitle,
}: {
  number: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="border-b border-border pb-2.5">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm bg-primary text-xs font-bold text-primary-foreground">
          {number}
        </span>
        <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
      </div>
      {subtitle && <p className="mt-1 pl-8.5 text-xs text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

const inputCls =
  'h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

const textareaCls =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

const labelTextCls = 'block text-xs font-medium text-foreground mb-1';

export function EmployeeOnboardingForm() {
  const { user, authLoading, workspace, publicSite, navigate, refreshWorkspace, setAuthUser, signOut, toast } =
    useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingEmployee = useMemo(() => {
    if (!user || !workspace?.employees) return null;
    const emailLower = (user.email || '').trim().toLowerCase();
    return (
      workspace.employees.find((e) => e.userId === user.id) ||
      workspace.employees.find((e) => (e.email || '').trim().toLowerCase() === emailLower) ||
      null
    );
  }, [user, workspace]);

  const assignedBusiness = useMemo(() => {
    if (!user?.businessId) return null;
    return workspace?.businesses.find((b) => b.id === user.businessId) || null;
  }, [user, workspace]);

  const orgName =
    assignedBusiness?.name ||
    workspace?.settings?.groupName ||
    publicSite?.settings?.groupName ||
    "G'GAP Multi-System";

  const logoUrl =
    assignedBusiness?.logoUrl ||
    workspace?.settings?.logoUrl ||
    publicSite?.settings?.logoUrl ||
    '';

  const roleLabel = (user?.role || 'staff')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  // 1. Passport & Personal / Identity
  const [passportPhotoUrl, setPassportPhotoUrl] = useState(
    existingEmployee?.passportPhotoUrl || user?.avatarUrl || ''
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [fullName, setFullName] = useState(existingEmployee?.fullName || user?.fullName || '');
  const [dateOfBirth, setDateOfBirth] = useState(existingEmployee?.dateOfBirth || '');
  const [gender, setGender] = useState(existingEmployee?.gender || '');
  const [maritalStatus, setMaritalStatus] = useState(existingEmployee?.maritalStatus || '');
  const [nationality, setNationality] = useState(existingEmployee?.nationality || 'Ghanaian');
  const [hometown, setHometown] = useState(existingEmployee?.hometown || '');
  const [phone, setPhone] = useState(existingEmployee?.phone || user?.phone || '');
  const [ghanaCardNumber, setGhanaCardNumber] = useState(existingEmployee?.ghanaCardNumber || '');
  const [residentialAddress, setResidentialAddress] = useState(
    existingEmployee?.residentialAddress || ''
  );
  const [region, setRegion] = useState(existingEmployee?.region || user?.region || 'Central');
  const [district, setDistrict] = useState(existingEmployee?.district || user?.district || '');
  const [ghanaPostGps, setGhanaPostGps] = useState(
    existingEmployee?.ghanaPostGps || user?.ghanaPostGps || ''
  );
  const [languagesSpoken, setLanguagesSpoken] = useState(existingEmployee?.languagesSpoken || '');

  // 2. Education, Qualifications & Experience
  const [highestQualification, setHighestQualification] = useState(
    existingEmployee?.highestQualification || ''
  );
  const [institution, setInstitution] = useState(existingEmployee?.institution || '');
  const [yearCompleted, setYearCompleted] = useState(existingEmployee?.yearCompleted || '');
  const [skills, setSkills] = useState(existingEmployee?.skills || '');
  const [previousExperience, setPreviousExperience] = useState(
    existingEmployee?.previousExperience || ''
  );

  // 3. Statutory & Payment Details
  const [ssnitNumber, setSsnitNumber] = useState(existingEmployee?.ssnitNumber || '');
  const [tinNumber, setTinNumber] = useState(existingEmployee?.tinNumber || '');
  const [payoutMethod, setPayoutMethod] = useState<'momo' | 'bank'>(
    existingEmployee?.payoutMethod || user?.payoutMethod || 'momo'
  );
  const [momoNetwork, setMomoNetwork] = useState(
    existingEmployee?.momoNetwork || user?.momoNetwork || 'MTN'
  );
  const [momoNumber, setMomoNumber] = useState(
    existingEmployee?.momoNumber || user?.momoNumber || user?.phone || ''
  );
  const [momoAccountName, setMomoAccountName] = useState(
    existingEmployee?.momoAccountName || user?.fullName || ''
  );
  const [bankName, setBankName] = useState(existingEmployee?.bankName || user?.bankName || '');
  const [bankBranch, setBankBranch] = useState(existingEmployee?.bankBranch || '');
  const [bankAccount, setBankAccount] = useState(
    existingEmployee?.bankAccount || user?.bankAccount || ''
  );
  const [bankAccountName, setBankAccountName] = useState(
    existingEmployee?.bankAccountName || user?.bankAccountName || user?.fullName || ''
  );

  // 4. Emergency Contact (Next of Kin)
  const [emergencyContactName, setEmergencyContactName] = useState(
    existingEmployee?.emergencyContactName || ''
  );
  const [emergencyContactRelation, setEmergencyContactRelation] = useState(
    existingEmployee?.emergencyContactRelation || ''
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    existingEmployee?.emergencyContactPhone || ''
  );
  const [emergencyContactAddress, setEmergencyContactAddress] = useState(
    existingEmployee?.emergencyContactAddress || ''
  );

  // 5. Referee / Guarantor
  const [guarantorName, setGuarantorName] = useState(existingEmployee?.guarantorName || '');
  const [guarantorRelation, setGuarantorRelation] = useState(
    existingEmployee?.guarantorRelation || ''
  );
  const [guarantorPhone, setGuarantorPhone] = useState(existingEmployee?.guarantorPhone || '');
  const [guarantorAddress, setGuarantorAddress] = useState(existingEmployee?.guarantorAddress || '');

  // 6. Account Security & Declaration
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [declared, setDeclared] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const hydratedUserRef = useRef(false);
  const hydratedEmpRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    if (!hydratedUserRef.current) {
      hydratedUserRef.current = true;
      setFullName((prev) => prev || user.fullName || '');
      setPhone((prev) => prev || user.phone || '');
      setRegion((prev) => prev || user.region || 'Central');
      setDistrict((prev) => prev || user.district || '');
      setGhanaPostGps((prev) => prev || user.ghanaPostGps || '');
      setMomoNumber((prev) => prev || user.momoNumber || user.phone || '');
      setMomoAccountName((prev) => prev || user.fullName || '');
      setBankAccountName((prev) => prev || user.fullName || '');
      if (user.avatarUrl) setPassportPhotoUrl((prev) => prev || user.avatarUrl || '');
    }
    if (existingEmployee && !hydratedEmpRef.current) {
      hydratedEmpRef.current = true;
      if (existingEmployee.passportPhotoUrl) setPassportPhotoUrl(existingEmployee.passportPhotoUrl);
      if (existingEmployee.fullName) setFullName(existingEmployee.fullName);
      if (existingEmployee.dateOfBirth) setDateOfBirth(existingEmployee.dateOfBirth);
      if (existingEmployee.gender) setGender(existingEmployee.gender);
      if (existingEmployee.maritalStatus) setMaritalStatus(existingEmployee.maritalStatus);
      if (existingEmployee.nationality) setNationality(existingEmployee.nationality);
      if (existingEmployee.hometown) setHometown(existingEmployee.hometown);
      if (existingEmployee.phone) setPhone(existingEmployee.phone);
      if (existingEmployee.ghanaCardNumber) setGhanaCardNumber(existingEmployee.ghanaCardNumber);
      if (existingEmployee.residentialAddress) setResidentialAddress(existingEmployee.residentialAddress);
      if (existingEmployee.region) setRegion(existingEmployee.region);
      if (existingEmployee.district) setDistrict(existingEmployee.district);
      if (existingEmployee.ghanaPostGps) setGhanaPostGps(existingEmployee.ghanaPostGps);
      if (existingEmployee.languagesSpoken) setLanguagesSpoken(existingEmployee.languagesSpoken);
      if (existingEmployee.highestQualification) setHighestQualification(existingEmployee.highestQualification);
      if (existingEmployee.institution) setInstitution(existingEmployee.institution);
      if (existingEmployee.yearCompleted) setYearCompleted(existingEmployee.yearCompleted);
      if (existingEmployee.skills) setSkills(existingEmployee.skills);
      if (existingEmployee.previousExperience) setPreviousExperience(existingEmployee.previousExperience);
      if (existingEmployee.ssnitNumber) setSsnitNumber(existingEmployee.ssnitNumber);
      if (existingEmployee.tinNumber) setTinNumber(existingEmployee.tinNumber);
      if (existingEmployee.payoutMethod) setPayoutMethod(existingEmployee.payoutMethod);
      if (existingEmployee.momoNetwork) setMomoNetwork(existingEmployee.momoNetwork);
      if (existingEmployee.momoNumber) setMomoNumber(existingEmployee.momoNumber);
      if (existingEmployee.momoAccountName) setMomoAccountName(existingEmployee.momoAccountName);
      if (existingEmployee.bankName) setBankName(existingEmployee.bankName);
      if (existingEmployee.bankBranch) setBankBranch(existingEmployee.bankBranch);
      if (existingEmployee.bankAccount) setBankAccount(existingEmployee.bankAccount);
      if (existingEmployee.bankAccountName) setBankAccountName(existingEmployee.bankAccountName);
      if (existingEmployee.emergencyContactName) setEmergencyContactName(existingEmployee.emergencyContactName);
      if (existingEmployee.emergencyContactRelation) setEmergencyContactRelation(existingEmployee.emergencyContactRelation);
      if (existingEmployee.emergencyContactPhone) setEmergencyContactPhone(existingEmployee.emergencyContactPhone);
      if (existingEmployee.emergencyContactAddress) setEmergencyContactAddress(existingEmployee.emergencyContactAddress);
      if (existingEmployee.guarantorName) setGuarantorName(existingEmployee.guarantorName);
      if (existingEmployee.guarantorRelation) setGuarantorRelation(existingEmployee.guarantorRelation);
      if (existingEmployee.guarantorPhone) setGuarantorPhone(existingEmployee.guarantorPhone);
      if (existingEmployee.guarantorAddress) setGuarantorAddress(existingEmployee.guarantorAddress);
    }
  }, [user, existingEmployee]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading your onboarding form...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
        <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <FileText className="size-6" />
          </div>
          <h1 className="text-xl font-semibold text-foreground">Sign in required</h1>
          <p className="text-sm text-muted-foreground">
            Please sign in with the email and temporary password sent to you via SMS to complete your
            Employee File.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth', { replace: true })}
            className="min-h-[44px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setPhotoBusy(true);
    try {
      const compressed = await compressPassportImage(file);
      setPassportPhotoUrl(compressed);
    } catch (err) {
      const msg = (err as Error).message || 'Could not process passport picture.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (!passportPhotoUrl) {
      setErrorMsg('Please upload your passport picture before submitting.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!fullName.trim()) {
      setErrorMsg('Full name is required.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('Phone number is required.');
      return;
    }
    if (!ssnitNumber.trim()) {
      setErrorMsg('SSNIT number is required (enter N/A only if not yet registered).');
      return;
    }
    if (payoutMethod === 'momo' && !momoNumber.trim()) {
      setErrorMsg('Please enter your Mobile Money number for salary payment.');
      return;
    }
    if (payoutMethod === 'bank' && (!bankName.trim() || !bankAccount.trim())) {
      setErrorMsg('Please enter your Bank name and Account number for salary payment.');
      return;
    }
    if (newPassword.trim()) {
      if (newPassword.trim().length < 6) {
        setErrorMsg('New password must be at least 6 characters.');
        return;
      }
      if (newPassword.trim() !== confirmPassword.trim()) {
        setErrorMsg('New password and confirmation password do not match.');
        return;
      }
    }
    if (!declared) {
      setErrorMsg('Please confirm the declaration checkbox before submitting your Employee File.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.completeOnboarding({
        fullName: fullName.trim(),
        phone: phone.trim(),
        passportPhotoUrl,
        dateOfBirth,
        gender,
        maritalStatus,
        nationality: nationality.trim() || 'Ghanaian',
        hometown: hometown.trim(),
        ghanaCardNumber: ghanaCardNumber.trim(),
        residentialAddress: residentialAddress.trim(),
        region,
        district: district.trim(),
        ghanaPostGps: ghanaPostGps.trim(),
        languagesSpoken: languagesSpoken.trim(),
        highestQualification,
        institution: institution.trim(),
        yearCompleted: yearCompleted.trim(),
        skills: skills.trim(),
        previousExperience: previousExperience.trim(),
        ssnitNumber: ssnitNumber.trim(),
        tinNumber: tinNumber.trim(),
        payoutMethod,
        momoNetwork,
        momoNumber: momoNumber.trim(),
        momoAccountName: momoAccountName.trim() || fullName.trim(),
        bankName: bankName.trim(),
        bankBranch: bankBranch.trim(),
        bankAccount: bankAccount.trim(),
        bankAccountName: bankAccountName.trim() || fullName.trim(),
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactRelation: emergencyContactRelation.trim(),
        emergencyContactPhone: emergencyContactPhone.trim(),
        emergencyContactAddress: emergencyContactAddress.trim(),
        guarantorName: guarantorName.trim(),
        guarantorRelation: guarantorRelation.trim(),
        guarantorPhone: guarantorPhone.trim(),
        guarantorAddress: guarantorAddress.trim(),
        ...(newPassword.trim() ? { newPassword: newPassword.trim() } : {}),
      });
      if (res.user) {
        setAuthUser(res.user);
      }
      await refreshWorkspace({ silent: true });
      toast('Employee file submitted successfully!', 'success');
      const finalUser = res.user || user;
      if (finalUser?.businessId && finalUser.role !== 'ceo') {
        navigate(`/businesses/${finalUser.businessId}`, { replace: true });
      } else if (finalUser?.role === 'ceo') {
        navigate('/payroll/employees', { replace: true });
      } else {
        navigate('/hub', { replace: true });
      }
    } catch (err) {
      const msg = (err as Error).message || 'Could not save your employee file.';
      setErrorMsg(msg);
      toast(msg, 'error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-muted/40 px-3 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-xs">
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={orgName}
                className="size-11 rounded-md border border-border bg-background object-contain p-1"
              />
            ) : (
              <div className="flex size-11 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <FileText className="size-5" />
              </div>
            )}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {orgName}
              </p>
              <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                Employee Personal Record &amp; Onboarding Form
              </h1>
              <p className="text-xs text-muted-foreground">
                Signed in as <span className="font-medium text-foreground">{user.email}</span> ·{' '}
                <span>{roleLabel}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {(user.role === 'ceo' || !user.needsOnboarding) && (
              <button
                type="button"
                onClick={() => navigate(user.role === 'ceo' ? '/payroll/employees' : '/profile')}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted cursor-pointer"
              >
                Back to Workspace
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/auth', { replace: true });
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <LogOut className="size-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {/* Instruction notice */}
        <div className="rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-xs text-foreground">
          Welcome, <span className="font-semibold">{user.fullName}</span>. Complete all sections
          below just like a formal employment application. Your details will be saved securely to
          your official <span className="font-semibold">Employee File</span> and used for HR and
          salary payments.
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-8 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-8"
        >
          {/* Section 1: Passport Picture & Personal Details */}
          <section className="space-y-5">
            <SectionHeading
              number="1"
              title="Personal & Identity Details"
              subtitle="Provide your official name, contact details, national ID, and a recent passport-size photograph."
            />

            {/* Passport Picture Box */}
            <div className="flex flex-col gap-4 rounded-lg border border-dashed border-border bg-muted/30 p-4 sm:flex-row sm:items-center">
              <div className="flex size-32 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
                {passportPhotoUrl ? (
                  <img
                    src={passportPhotoUrl}
                    alt="Passport photograph preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-center text-muted-foreground">
                    <User className="size-8 opacity-50" />
                    <span className="text-[11px] font-medium">Passport Photo</span>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">
                  Passport Picture <span className="text-destructive">*</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Upload a clear, recent head-and-shoulders photo on a plain background (PNG, JPG,
                  or WEBP). It will be stored in your Employee File and used as your profile photo.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    <Camera className="size-3.5" />
                    {photoBusy
                      ? 'Processing...'
                      : passportPhotoUrl
                        ? 'Change passport picture'
                        : 'Upload passport picture'}
                  </button>
                  {passportPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setPassportPhotoUrl('')}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2">
                <label className={labelTextCls}>
                  Full Name (as on Ghana Card) <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Kwame Mensah"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Date of Birth <span className="text-destructive">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Gender <span className="text-destructive">*</span>
                </label>
                <select
                  required
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
              <div>
                <label className={labelTextCls}>
                  Marital Status <span className="text-destructive">*</span>
                </label>
                <select
                  required
                  value={maritalStatus}
                  onChange={(e) => setMaritalStatus(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select status</option>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                  <option value="Divorced">Divorced</option>
                  <option value="Widowed">Widowed</option>
                </select>
              </div>
              <div>
                <label className={labelTextCls}>Nationality</label>
                <input
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  placeholder="Ghanaian"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>Hometown</label>
                <input
                  value={hometown}
                  onChange={(e) => setHometown(e.target.value)}
                  placeholder="e.g. Mankessim"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Phone Number <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="024 000 0000"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>Email Address</label>
                <input
                  type="email"
                  readOnly
                  value={user.email}
                  className={`${inputCls} bg-muted/60 text-muted-foreground`}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Ghana Card Number <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={ghanaCardNumber}
                  onChange={(e) => setGhanaCardNumber(e.target.value.toUpperCase())}
                  placeholder="GHA-000000000-0"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelTextCls}>
                  Residential Address / Landmark <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={residentialAddress}
                  onChange={(e) => setResidentialAddress(e.target.value)}
                  placeholder="House number, street name, town / city"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Region <span className="text-destructive">*</span>
                </label>
                <select
                  required
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className={inputCls}
                >
                  {GHANA_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelTextCls}>
                  District / Municipality <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="e.g. Mfantseman"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>GhanaPost GPS Address</label>
                <input
                  value={ghanaPostGps}
                  onChange={(e) => setGhanaPostGps(e.target.value.toUpperCase())}
                  placeholder="e.g. CF-1003-1003"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className={labelTextCls}>Languages Spoken</label>
                <input
                  value={languagesSpoken}
                  onChange={(e) => setLanguagesSpoken(e.target.value)}
                  placeholder="e.g. English, Fante, Twi"
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* Section 2: Education, Qualifications & Experience */}
          <section className="space-y-4">
            <SectionHeading
              number="2"
              title="Education, Qualifications & Experience"
              subtitle="List your highest educational level, core skills, and relevant prior experience."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelTextCls}>
                  Highest Qualification <span className="text-destructive">*</span>
                </label>
                <select
                  required
                  value={highestQualification}
                  onChange={(e) => setHighestQualification(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select qualification</option>
                  <option value="BECE / JHS">BECE / JHS</option>
                  <option value="WASSCE / SHS">WASSCE / SHS</option>
                  <option value="NVTI / Technical / Vocational">NVTI / Technical / Vocational</option>
                  <option value="Certificate">Certificate</option>
                  <option value="Diploma / HND">Diploma / HND</option>
                  <option value="Bachelor's Degree">Bachelor&apos;s Degree</option>
                  <option value="Master's Degree">Master&apos;s Degree</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className={labelTextCls}>School / Institution Attended</label>
                <input
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Name of school or university"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>Year Completed</label>
                <input
                  value={yearCompleted}
                  onChange={(e) => setYearCompleted(e.target.value)}
                  placeholder="e.g. 2022"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-3">
                <label className={labelTextCls}>Key Skills / Specialties</label>
                <input
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="e.g. Graphic design, Large format printing, Customer service, Excel"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-3">
                <label className={labelTextCls}>Previous Work Experience (Optional)</label>
                <textarea
                  rows={3}
                  value={previousExperience}
                  onChange={(e) => setPreviousExperience(e.target.value)}
                  placeholder="Briefly describe your previous workplace(s), role(s), and duration..."
                  className={textareaCls}
                />
              </div>
            </div>
          </section>

          {/* Section 3: Statutory & Payment Details */}
          <section className="space-y-4">
            <SectionHeading
              number="3"
              title="Statutory & Salary Payment Details"
              subtitle="Provide your SSNIT number, TIN (if available), and how you want to receive your salary."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelTextCls}>
                  SSNIT Number <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={ssnitNumber}
                  onChange={(e) => setSsnitNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. C012345678901 (or N/A if pending)"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelTextCls}>GRA TIN Number (Optional)</label>
                <input
                  value={tinNumber}
                  onChange={(e) => setTinNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. P0012345678"
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-4">
              <p className="text-xs font-semibold text-foreground">
                Preferred Salary Payout Method <span className="text-destructive">*</span>
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPayoutMethod('momo')}
                  className={`flex items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                    payoutMethod === 'momo'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-muted'
                  }`}
                >
                  <Smartphone className="size-4 shrink-0" />
                  <div>
                    <p>Mobile Money (MoMo)</p>
                    <p className="font-normal text-muted-foreground">MTN, Telecel, or AirtelTigo</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPayoutMethod('bank')}
                  className={`flex items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                    payoutMethod === 'bank'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-muted'
                  }`}
                >
                  <Landmark className="size-4 shrink-0" />
                  <div>
                    <p>Bank Account</p>
                    <p className="font-normal text-muted-foreground">Direct bank transfer</p>
                  </div>
                </button>
              </div>

              {payoutMethod === 'momo' ? (
                <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
                  <div>
                    <label className={labelTextCls}>
                      Network <span className="text-destructive">*</span>
                    </label>
                    <select
                      value={momoNetwork}
                      onChange={(e) => setMomoNetwork(e.target.value)}
                      className={inputCls}
                    >
                      <option value="MTN">MTN Mobile Money</option>
                      <option value="Telecel">Telecel Cash</option>
                      <option value="AirtelTigo">AirtelTigo Money</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelTextCls}>
                      MoMo Number <span className="text-destructive">*</span>
                    </label>
                    <input
                      required={payoutMethod === 'momo'}
                      value={momoNumber}
                      onChange={(e) => setMomoNumber(e.target.value)}
                      placeholder="024 000 0000"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelTextCls}>
                      Registered MoMo Name <span className="text-destructive">*</span>
                    </label>
                    <input
                      required={payoutMethod === 'momo'}
                      value={momoAccountName}
                      onChange={(e) => setMomoAccountName(e.target.value)}
                      placeholder="Name shown on wallet"
                      className={inputCls}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                  <div>
                    <label className={labelTextCls}>
                      Bank Name <span className="text-destructive">*</span>
                    </label>
                    <input
                      required={payoutMethod === 'bank'}
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. GCB Bank, Ecobank, Fidelity"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelTextCls}>Branch</label>
                    <input
                      value={bankBranch}
                      onChange={(e) => setBankBranch(e.target.value)}
                      placeholder="e.g. Mankessim Branch"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelTextCls}>
                      Account Number <span className="text-destructive">*</span>
                    </label>
                    <input
                      required={payoutMethod === 'bank'}
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      placeholder="Enter bank account number"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelTextCls}>
                      Account Holder Name <span className="text-destructive">*</span>
                    </label>
                    <input
                      required={payoutMethod === 'bank'}
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                      placeholder="Exact name on bank account"
                      className={inputCls}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Emergency Contact (Next of Kin) */}
          <section className="space-y-4">
            <SectionHeading
              number="4"
              title="Emergency Contact (Next of Kin)"
              subtitle="Person to contact immediately in case of an emergency."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelTextCls}>
                  Full Name <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Next of kin full name"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Relationship <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={emergencyContactRelation}
                  onChange={(e) => setEmergencyContactRelation(e.target.value)}
                  placeholder="e.g. Mother, Spouse, Brother"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Phone Number <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="024 000 0000"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>Residential Address</label>
                <input
                  value={emergencyContactAddress}
                  onChange={(e) => setEmergencyContactAddress(e.target.value)}
                  placeholder="Town / landmark / house address"
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* Section 5: Referee / Guarantor */}
          <section className="space-y-4">
            <SectionHeading
              number="5"
              title="Referee / Guarantor"
              subtitle="A credible person who can vouch for your character and employment."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelTextCls}>
                  Guarantor Full Name <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={guarantorName}
                  onChange={(e) => setGuarantorName(e.target.value)}
                  placeholder="Full name of guarantor or referee"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Relationship / Occupation <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={guarantorRelation}
                  onChange={(e) => setGuarantorRelation(e.target.value)}
                  placeholder="e.g. Pastor, Former Employer, Teacher"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>
                  Phone Number <span className="text-destructive">*</span>
                </label>
                <input
                  required
                  value={guarantorPhone}
                  onChange={(e) => setGuarantorPhone(e.target.value)}
                  placeholder="024 000 0000"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelTextCls}>Residential / Work Address</label>
                <input
                  value={guarantorAddress}
                  onChange={(e) => setGuarantorAddress(e.target.value)}
                  placeholder="Address or workplace"
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* Section 6: Account Security & Declaration */}
          <section className="space-y-4">
            <SectionHeading
              number="6"
              title="Account Security & Declaration"
              subtitle="Recommended: replace your temporary SMS password with a personal password you can remember."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelTextCls}>New Password (Optional, min. 6 chars)</label>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className={`${inputCls} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    aria-label={showNewPw ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showNewPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className={labelTextCls}>Confirm New Password</label>
                <div className="relative">
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className={`${inputCls} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((v) => !v)}
                    aria-label={showConfirmPw ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showConfirmPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-4 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={declared}
                onChange={(e) => setDeclared(e.target.checked)}
                className="mt-0.5 size-4 rounded border-input accent-primary cursor-pointer"
              />
              <span>
                <span className="font-semibold">Declaration:</span> I certify that the personal,
                educational, statutory (SSNIT/Ghana Card), payment, emergency contact, and guarantor
                information provided above is true and complete to the best of my knowledge, and may
                be kept in my official Employee File at <span className="font-semibold">{orgName}</span>.
              </span>
            </label>
          </section>

          {/* Submit Footer */}
          <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-border pt-5 sm:flex-row sm:items-center">
            <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" />
              Saved securely to your official Employee File
            </p>
            <button
              type="submit"
              disabled={saving || photoBusy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="size-4" />
              {saving ? 'Submitting Employee File...' : 'Submit Employee File & Enter Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
