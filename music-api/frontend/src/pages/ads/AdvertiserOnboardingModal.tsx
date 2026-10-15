import { useState, type FormEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useAdvertiser } from '../../context/AdvertiserContext';
import { registerAdvertiser } from '../../lib/adsApi';
import type { AdvertiserAccountType, RegisterAdvertiserInput } from '../../types/ads';

export function AdvertiserOnboardingModal({
  isOpen,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
}) {
  const { token, user } = useAuth();
  const { refreshAdvertiser } = useAdvertiser();

  const [accountType, setAccountType] = useState<AdvertiserAccountType>('individual');
  const [displayName, setDisplayName] = useState(user?.name || '');
  const [companyName, setCompanyName] = useState('');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [taxId, setTaxId] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token) {
      setErrorMessage('Please sign in to register as an advertiser.');
      return;
    }

    if (!displayName.trim()) {
      setErrorMessage('Display name is required.');
      return;
    }

    if (!contactEmail.trim()) {
      setErrorMessage('Contact email is required.');
      return;
    }

    if ((accountType === 'company' || accountType === 'organization') && !companyName.trim()) {
      setErrorMessage('Company / Organization legal name is required.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const input: RegisterAdvertiserInput = {
      account_type: accountType,
      display_name: displayName.trim(),
      company_name: companyName.trim(),
      contact_email: contactEmail.trim(),
      contact_phone: contactPhone.trim(),
      website_url: websiteUrl.trim(),
      tax_id: taxId.trim(),
      business_address: businessAddress.trim(),
    };

    try {
      await registerAdvertiser(input, token);
      await refreshAdvertiser();
      if (onSuccess) {
        onSuccess();
      }
      if (onClose) {
        onClose();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to register advertiser profile';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="ad-modal-overlay">
      <div className="ad-modal-card">
        <div className="ad-modal-header">
          <div>
            <h2 className="ad-modal-title">Register Advertiser Profile</h2>
            <p className="ad-form-hint">
              Create an advertiser account to launch, manage, and track campaigns on Salemx.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              className="ad-modal-close"
              aria-label="Close"
              onClick={onClose}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {errorMessage && (
          <div className="ad-notice ad-notice-warn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <div>{errorMessage}</div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Account Type Selection */}
          <div className="ad-form-group">
            <label className="ad-form-label">
              Account Type <span className="required">*</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
              {(['individual', 'company', 'organization'] as AdvertiserAccountType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setAccountType(type)}
                  className={`ad-btn ${accountType === type ? 'ad-btn-primary' : 'ad-btn-secondary'}`}
                  style={{ textTransform: 'capitalize', padding: '8px' }}
                >
                  {type}
                </button>
              ))}
            </div>
            <div className="ad-form-hint">
              {accountType === 'individual'
                ? 'For solo artists, independent creators, and personal promoters.'
                : 'For registered businesses, agencies, labels, and commercial enterprises.'}
            </div>
          </div>

          {/* Display Name */}
          <div className="ad-form-group">
            <label className="ad-form-label" htmlFor="adv-display-name">
              Display Name <span className="required">*</span>
            </label>
            <input
              id="adv-display-name"
              type="text"
              className="ad-form-input"
              placeholder="e.g. Acme Media or John Doe"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>

          {/* Company Name (if company or org) */}
          {(accountType === 'company' || accountType === 'organization') && (
            <div className="ad-form-group">
              <label className="ad-form-label" htmlFor="adv-company-name">
                Company / Organization Legal Name <span className="required">*</span>
              </label>
              <input
                id="adv-company-name"
                type="text"
                className="ad-form-input"
                placeholder="e.g. Acme Corporation Ltd"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                required
              />
            </div>
          )}

          {/* Contact Email & Phone */}
          <div className="ad-form-grid-2">
            <div className="ad-form-group">
              <label className="ad-form-label" htmlFor="adv-email">
                Contact Email <span className="required">*</span>
              </label>
              <input
                id="adv-email"
                type="email"
                className="ad-form-input"
                placeholder="billing@example.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                required
              />
            </div>

            <div className="ad-form-group">
              <label className="ad-form-label" htmlFor="adv-phone">
                Contact Phone
              </label>
              <input
                id="adv-phone"
                type="tel"
                className="ad-form-input"
                placeholder="+234 800 000 0000"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
              />
            </div>
          </div>

          {/* Website URL & Tax ID */}
          <div className="ad-form-grid-2">
            <div className="ad-form-group">
              <label className="ad-form-label" htmlFor="adv-website">
                Website URL
              </label>
              <input
                id="adv-website"
                type="url"
                className="ad-form-input"
                placeholder="https://example.com"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
              />
            </div>

            <div className="ad-form-group">
              <label className="ad-form-label" htmlFor="adv-tax-id">
                Tax ID / Business Reg No
              </label>
              <input
                id="adv-tax-id"
                type="text"
                className="ad-form-input"
                placeholder="e.g. RC-1234567"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
              />
            </div>
          </div>

          {/* Business Address */}
          <div className="ad-form-group">
            <label className="ad-form-label" htmlFor="adv-address">
              Business Address
            </label>
            <input
              id="adv-address"
              type="text"
              className="ad-form-input"
              placeholder="Suite 100, Commercial Avenue, Lagos"
              value={businessAddress}
              onChange={(e) => setBusinessAddress(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>
            {onClose && (
              <button
                type="button"
                className="ad-btn ad-btn-secondary"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="ad-btn ad-btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating Profile...' : 'Complete Advertiser Registration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AdvertiserOnboardingModal;
