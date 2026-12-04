import { Baby, Bone, Brain, Ear, Eye, Flower2, HeartPulse, ScanFace, Stethoscope, type LucideIcon } from 'lucide-react';

const specialtyIcons: Record<string, LucideIcon> = {
  'heart-pulse': HeartPulse,
  'scan-face': ScanFace,
  baby: Baby,
  bone: Bone,
  eye: Eye,
  flower: Flower2,
  brain: Brain,
  ear: Ear,
};

export function SpecialtyIcon({ icon, className = 'size-6' }: { icon: string; className?: string }) {
  const Icon = specialtyIcons[icon] ?? Stethoscope;
  return <Icon className={className} />;
}

const avatarColors = [
  'from-brand-500 to-brand-700',
  'from-sky-500 to-indigo-600',
  'from-emerald-500 to-teal-700',
  'from-violet-500 to-purple-700',
  'from-rose-400 to-pink-600',
  'from-amber-400 to-orange-600',
];

/** Initials avatar with a stable colour per person */
export function Avatar({ id, firstName, lastName, size = 'md' }: { id: number; firstName: string; lastName: string; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'size-9 text-xs', md: 'size-12 text-sm', lg: 'size-20 text-2xl' }[size];
  return (
    <div className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white shadow-sm ${avatarColors[id % avatarColors.length]} ${sizes}`}>
      {firstName.charAt(0)}
      {lastName.charAt(0)}
    </div>
  );
}
