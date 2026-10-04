import { Eye, EyeOff } from 'lucide-react';
import { useFinancialPrivacy } from '../contexts/FinancialPrivacyContext';
import { useLanguage } from '../contexts/LanguageContext';

export default function FinancialPrivacyToggle({ inverse = false }: { inverse?: boolean }) {
  const { hidden, toggle } = useFinancialPrivacy();
  const { pick } = useLanguage();
  const label = hidden ? pick('Tampilkan nominal', 'Show amounts') : pick('Sembunyikan nominal', 'Hide amounts');
  const Icon = hidden ? Eye : EyeOff;

  return (
    <button
      type="button"
      onClick={toggle}
      className={`financial-privacy-toggle ${inverse ? 'financial-privacy-toggle-inverse' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={hidden}
    >
      <Icon className="h-4 w-4" />
      <span>{label}</span>
    </button>
  );
}
