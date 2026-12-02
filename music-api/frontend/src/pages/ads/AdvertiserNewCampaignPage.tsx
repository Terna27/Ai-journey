import { useEffect, useState } from 'react';
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  createAdvertiserCampaign,
  getAdvertisingPlans,
  getAdvertisingPlacements,
  uploadCreativeMedia,
} from '../../lib/adsApi';
import {
  CREATIVE_UPLOAD_ACCEPT,
  useMP3PreviewUrl,
  validateSelectedCreativeFile,
} from '../../lib/creativeUpload';
import type { AdPlacement, AdvertisingPlan, CampaignObjective } from '../../types/ads';
import './AdvertiserPortal.css';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const OBJECTIVES: { value: CampaignObjective; label: string; description: string }[] = [
  {
    value: 'brand_awareness',
    label: 'Brand Awareness',
    description: 'Maximize visibility and recall among Salemx listeners and video reel viewers.',
  },
  {
    value: 'traffic',
    label: 'Website & App Traffic',
    description: 'Send users to your external website, landing page, or online shop.',
  },
  {
    value: 'conversions',
    label: 'Sales & Conversions',
    description: 'Drive high-intent actions, sign-ups, ticket bookings, or purchases.',
  },
  {
    value: 'engagement',
    label: 'Music & Reels Engagement',
    description: 'Promote audio tracks, releases, or reels content to engage Salemx listeners and viewers.',
  },
  {
    value: 'app_promotion',
    label: 'App & Release Promotion',
    description: 'Drive downloads, app installations, and broad discovery across Salemx platforms.',
  },
];

export default function AdvertiserNewCampaignPage() {
  const { token, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedPlanId = searchParams.get('plan_id');

  // Wizard step (1 to 4)
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Available metadata
  const [plans, setPlans] = useState<AdvertisingPlan[]>([]);
  const [placements, setPlacements] = useState<AdPlacement[]>([]);
  const [isLoadingMeta, setIsLoadingMeta] = useState(true);

  // Step 1: Basics
  const [campaignName, setCampaignName] = useState('');
  const [objective, setObjective] = useState<string>('brand_awareness');

  // Step 2: Plan & Budget
  const [selectedPlanId, setSelectedPlanId] = useState<number | undefined>(
    preselectedPlanId ? parseInt(preselectedPlanId, 10) : undefined,
  );
  const [budgetMajor, setBudgetMajor] = useState<string>('25000');
  const [currency, setCurrency] = useState('NGN');

  // Step 3: Placements & Schedule
  const [selectedPlacementIds, setSelectedPlacementIds] = useState<number[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Step 4: Creative Upload (Optional during creation)
  const [creativeFile, setCreativeFile] = useState<File | null>(null);
  const audioPreviewUrl = useMP3PreviewUrl(creativeFile);
  const [creativeName, setCreativeName] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');

  // Submitting state & errors
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setIsLoadingMeta(true);
    Promise.all([getAdvertisingPlans(), getAdvertisingPlacements()])
      .then(([plansData, placementsData]) => {
        if (!mounted) return;
        setPlans(plansData || []);
        setPlacements(placementsData || []);

        // Default placements: select active placements by default
        const activePlacementIds = (placementsData || [])
          .filter((p) => p.is_active)
          .map((p) => p.id);
        setSelectedPlacementIds(activePlacementIds);

        // Check if preselected plan exists and is active
        if (preselectedPlanId) {
          const matchedPlan = (plansData || []).find(
            (p) => p.id === parseInt(preselectedPlanId, 10),
          );
          if (matchedPlan && matchedPlan.is_active) {
            setSelectedPlanId(matchedPlan.id);
            setBudgetMajor((matchedPlan.price_amount / 100).toString());
            setCurrency(matchedPlan.currency);
          } else if (matchedPlan && !matchedPlan.is_active) {
            setSelectedPlanId(undefined);
            setFormError(`The requested package '${matchedPlan.name}' is currently in review and unavailable for purchase.`);
          }
        }
      })
      .catch((err) => {
        if (mounted) {
          setFormError(err instanceof Error ? err.message : 'Failed to load plans or placements');
        }
      })
      .finally(() => {
        if (mounted) setIsLoadingMeta(false);
      });

    return () => {
      mounted = false;
    };
  }, [preselectedPlanId]);

  const handlePlanSelection = (planId: number | undefined) => {
    setSelectedPlanId(planId);
    if (planId) {
      const plan = plans.find((p) => p.id === planId);
      if (plan) {
        setBudgetMajor((plan.price_amount / 100).toString());
        setCurrency(plan.currency);
      }
    }
  };

  const togglePlacement = (placementId: number) => {
    setSelectedPlacementIds((prev) =>
      prev.includes(placementId)
        ? prev.filter((id) => id !== placementId)
        : [...prev, placementId],
    );
  };

  // Validation per step
  const validateStep = (step: number): boolean => {
    setFormError(null);
    if (step === 1) {
      if (!campaignName.trim()) {
        setFormError('Please enter a campaign name.');
        return false;
      }
      return true;
    }

    if (step === 2) {
      const budgetNum = parseFloat(budgetMajor);
      if (isNaN(budgetNum) || budgetNum <= 0) {
        setFormError('Please enter a valid positive budget amount.');
        return false;
      }
      return true;
    }

    if (step === 3) {
      if (selectedPlacementIds.length === 0) {
        setFormError('Please select at least one active advertising placement.');
        return false;
      }
      if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
        setFormError('End date must be after the start date.');
        return false;
      }
      return true;
    }

    if (step === 4) {
      if (creativeFile) {
        const fileError = validateSelectedCreativeFile(creativeFile);
        if (fileError) {
          setFormError(fileError);
          return false;
        }
        if (!destinationUrl.trim()) {
          setFormError('Destination URL is required when uploading a creative asset.');
          return false;
        }
        if (!/^https?:\/\//i.test(destinationUrl.trim())) {
          setFormError('Destination URL must start with http:// or https://');
          return false;
        }
      }
      return true;
    }

    return true;
  };

  const handleNextStep = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(prev + 1, 4));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrevStep = () => {
    setFormError(null);
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateCampaign = async () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3) || !validateStep(4)) {
      return;
    }

    if (!token) {
      setFormError('You must be signed in to create a campaign.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const budgetMinor = Math.round(parseFloat(budgetMajor) * 100);

      const campaignResult = await createAdvertiserCampaign(
        {
          name: campaignName.trim(),
          objective,
          plan_id: selectedPlanId,
          budget_amount: budgetMinor,
          currency: currency.toUpperCase(),
          start_date: startDate ? new Date(startDate).toISOString() : undefined,
          end_date: endDate ? new Date(endDate).toISOString() : undefined,
          placement_ids: selectedPlacementIds,
        },
        token,
      );

      const createdCampaignId = campaignResult.campaign?.id || campaignResult.id;

      // If user provided a creative file, upload it immediately
      if (creativeFile) {
        await uploadCreativeMedia(
          createdCampaignId,
          creativeFile,
          creativeName.trim() || creativeFile.name,
          destinationUrl.trim(),
          token,
        );
      }

      // Navigate to campaign detail page
      navigate(`/advertiser/campaigns/${createdCampaignId}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create campaign');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="advertiser-container">
      {/* Title */}
      <div className="advertiser-page-title-row" style={{ marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="advertiser-page-heading">Create New Campaign</h1>
            {isSuperAdmin && (
              <span className="ad-badge ad-badge-active">Payment exempt</span>
            )}
          </div>
          <div className="advertiser-page-subheading">
            Configure your objective, {isSuperAdmin ? 'reference budget' : 'budget'}, target placements, and creative assets.
          </div>
        </div>

        <NavLink to="/advertiser/campaigns" className="ad-btn ad-btn-outline ad-btn-sm">
          Cancel
        </NavLink>
      </div>

      {isSuperAdmin && (
        <div className="ad-notice ad-notice-info" style={{ maxWidth: 760, margin: '0 auto 14px', padding: '10px 14px', fontSize: '0.84rem' }}>
          <div>
            <strong>Payment exempt (Super Admin):</strong> No Paystack checkout or payment record is required. Budget values are API reference amounts only; creative approval and placement rules still apply.
          </div>
        </div>
      )}

      {/* Stepper Wizard Indicator */}
      <div className="ad-stepper" style={{ maxWidth: 720, margin: '0 auto 16px' }}>
        <div className={`ad-stepper-item ${currentStep === 1 ? 'active' : currentStep > 1 ? 'completed' : ''}`}>
          <div className="ad-stepper-circle">
            {currentStep > 1 ? '✓' : '1'}
          </div>
          <span className="ad-stepper-label">Objective</span>
        </div>

        <div className={`ad-stepper-item ${currentStep === 2 ? 'active' : currentStep > 2 ? 'completed' : ''}`}>
          <div className="ad-stepper-circle">
            {currentStep > 2 ? '✓' : '2'}
          </div>
          <span className="ad-stepper-label">{isSuperAdmin ? 'Reference Budget' : 'Budget & Plan'}</span>
        </div>

        <div className={`ad-stepper-item ${currentStep === 3 ? 'active' : currentStep > 3 ? 'completed' : ''}`}>
          <div className="ad-stepper-circle">
            {currentStep > 3 ? '✓' : '3'}
          </div>
          <span className="ad-stepper-label">Placements</span>
        </div>

        <div className={`ad-stepper-item ${currentStep === 4 ? 'active' : ''}`}>
          <div className="ad-stepper-circle">4</div>
          <span className="ad-stepper-label">Creative & Review</span>
        </div>
      </div>

      {isLoadingMeta ? (
        <div style={{ textAlign: 'center', padding: '60px 20px' }}>
          <div style={{ display: 'inline-block', width: 32, height: 32, border: '3px solid rgba(255, 94, 58, 0.2)', borderTopColor: '#FF5E3A', borderRadius: '50%', animation: 'adSpin 0.8s linear infinite' }} />
          <p style={{ marginTop: 12, color: 'var(--ad-text-muted)' }}>Loading campaign setup options...</p>
        </div>
      ) : (
        <div className="ad-wizard-shell">
          {/* STEP 1: Objective & Name */}
          {currentStep === 1 && (
        <div className="ad-form-card">
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 6px', color: 'var(--ad-text-main)' }}>
            Step 1: Campaign Name & Primary Objective
          </h2>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 24px' }}>
            Choose what you want to achieve with this campaign.
          </p>

          <div className="ad-form-group">
            <label className="ad-form-label">
              Campaign Name <span className="required">*</span>
            </label>
            <input
              type="text"
              className="ad-form-input"
              placeholder="e.g. Summer Single Release 2026, Black Friday Sale"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              required
            />
            <div className="ad-form-hint">A descriptive name to organize your campaigns.</div>
          </div>

          <div className="ad-form-group" style={{ marginBottom: 0 }}>
            <label className="ad-form-label">Campaign Objective</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {OBJECTIVES.map((obj) => (
                <div
                  key={obj.value}
                  onClick={() => setObjective(obj.value)}
                  style={{
                    padding: 16,
                    borderRadius: 'var(--ad-radius-md)',
                    border: `2px solid ${objective === obj.value ? 'var(--ad-primary)' : 'var(--ad-border)'}`,
                    background: objective === obj.value ? 'rgba(255, 94, 58, 0.04)' : 'var(--ad-bg-subtle)',
                    cursor: 'pointer',
                    transition: 'var(--ad-transition)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.95rem', color: 'var(--ad-text-main)' }}>{obj.label}</strong>
                    <input
                      type="radio"
                      name="objective"
                      checked={objective === obj.value}
                      onChange={() => setObjective(obj.value)}
                    />
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)', lineHeight: 1.4 }}>
                    {obj.description}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Plan & Budget */}
      {currentStep === 2 && (
        <div className="ad-form-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--ad-text-main)' }}>
              {isSuperAdmin ? 'Step 2: Reference Plan & Reference Budget' : 'Step 2: Select Advertising Plan & Budget'}
            </h2>
            {isSuperAdmin && (
              <span className="ad-badge ad-badge-active">Payment exempt</span>
            )}
          </div>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 24px' }}>
            {isSuperAdmin
              ? 'The backend requires a positive budget or package as a reference amount only. No Paystack charge or payment record will be created.'
              : 'Choose an official plan package or specify a custom budget for this campaign.'}
          </p>

          <div className="ad-form-group">
            <label className="ad-form-label">Preset Package (Optional)</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
              <div
                onClick={() => handlePlanSelection(undefined)}
                style={{
                  padding: 16,
                  borderRadius: 'var(--ad-radius-md)',
                  border: `2px solid ${selectedPlanId === undefined ? 'var(--ad-primary)' : 'var(--ad-border)'}`,
                  background: selectedPlanId === undefined ? 'rgba(255, 94, 58, 0.04)' : 'var(--ad-bg-subtle)',
                  cursor: 'pointer',
                }}
              >
                <strong>{isSuperAdmin ? 'Custom Reference Amount' : 'Custom Campaign'}</strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)', marginTop: 4 }}>
                  {isSuperAdmin
                    ? 'Enter a reference amount and choose flight dates.'
                    : 'Set your own custom budget and flight dates.'}
                </div>
              </div>

              {plans.map((p) => {
                const isSelected = selectedPlanId === p.id;
                const isInactive = !p.is_active;

                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      if (!isInactive) handlePlanSelection(p.id);
                    }}
                    style={{
                      padding: 16,
                      borderRadius: 'var(--ad-radius-md)',
                      border: `2px solid ${isSelected ? 'var(--ad-primary)' : 'var(--ad-border)'}`,
                      background: isSelected ? 'rgba(255, 94, 58, 0.04)' : 'var(--ad-bg-subtle)',
                      cursor: isInactive ? 'not-allowed' : 'pointer',
                      opacity: isInactive ? 0.6 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{p.name}</strong>
                      {isInactive && (
                        <span className="ad-badge ad-badge-draft" style={{ fontSize: '0.65rem' }}>
                          In Review
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--ad-primary)', marginTop: 4 }}>
                      {formatMoney(p.price_amount, p.currency)}
                      {isSuperAdmin && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--ad-text-muted)', fontWeight: 500, marginLeft: 6 }}>
                          (reference)
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ad-text-muted)', marginTop: 2 }}>
                      {p.duration_days} Days Flight
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ad-form-grid-2">
            <div className="ad-form-group" style={{ marginBottom: 0 }}>
              <label className="ad-form-label">
                {isSuperAdmin ? `Reference Budget Amount (${currency})` : `Budget Amount (${currency})`}{' '}
                <span className="required">*</span>
              </label>
              <input
                type="number"
                min="1"
                step="any"
                className="ad-form-input"
                placeholder="25000"
                value={budgetMajor}
                onChange={(e) => setBudgetMajor(e.target.value)}
                required
              />
              <div className="ad-form-hint">
                {isSuperAdmin
                  ? `Reference value required by API (${formatMoney(Math.round(parseFloat(budgetMajor || '0') * 100), currency)}) — ₦0.00 charged.`
                  : `Minor currency conversion: ${formatMoney(Math.round(parseFloat(budgetMajor || '0') * 100), currency)}`}
              </div>
            </div>

            <div className="ad-form-group" style={{ marginBottom: 0 }}>
              <label className="ad-form-label">Currency</label>
              <select
                className="ad-form-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="NGN">NGN (Nigerian Naira - ₦)</option>
                <option value="USD">USD (US Dollar - $)</option>
                <option value="EUR">EUR (Euro - €)</option>
                <option value="GBP">GBP (British Pound - £)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Placements & Schedule */}
      {currentStep === 3 && (
        <div className="ad-form-card">
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 6px', color: 'var(--ad-text-main)' }}>
            Step 3: Target Placements & Campaign Schedule
          </h2>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 24px' }}>
            Select which Salemx surfaces will deliver your advertisement.
          </p>

          <div className="ad-form-group">
            <label className="ad-form-label">
              Advertising Placements <span className="required">*</span>
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {placements.map((plc) => {
                const isSelected = selectedPlacementIds.includes(plc.id);
                const isInactive = !plc.is_active;

                return (
                  <div
                    key={plc.id}
                    onClick={() => {
                      if (!isInactive) togglePlacement(plc.id);
                    }}
                    style={{
                      padding: 16,
                      borderRadius: 'var(--ad-radius-md)',
                      border: `2px solid ${isSelected ? 'var(--ad-primary)' : 'var(--ad-border)'}`,
                      background: isSelected ? 'rgba(255, 94, 58, 0.04)' : 'var(--ad-bg-subtle)',
                      cursor: isInactive ? 'not-allowed' : 'pointer',
                      opacity: isInactive ? 0.6 : 1,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 14,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={isInactive}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => {
                        if (!isInactive) togglePlacement(plc.id);
                      }}
                      style={{ marginTop: 4 }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.95rem', color: 'var(--ad-text-main)' }}>{plc.name}</strong>
                        {isInactive ? (
                          <span className="ad-badge ad-badge-draft" style={{ fontSize: '0.68rem' }}>
                            Inactive / Soon
                          </span>
                        ) : (
                          <span className="ad-badge ad-badge-active" style={{ fontSize: '0.68rem' }}>
                            Active Inventory
                          </span>
                        )}
                      </div>
                      <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.82rem', margin: '4px 0 6px' }}>
                        {plc.description}
                      </p>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ad-text-dim)' }}>
                        Supported formats: <strong>{plc.supported_formats.join(', ')}</strong> · Location: <strong>{plc.location}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ad-form-grid-2">
            <div className="ad-form-group" style={{ marginBottom: 0 }}>
              <label className="ad-form-label">Flight Start Date (Optional)</label>
              <input
                type="date"
                className="ad-form-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <div className="ad-form-hint">Leave blank to start immediately upon approval.</div>
            </div>

            <div className="ad-form-group" style={{ marginBottom: 0 }}>
              <label className="ad-form-label">Flight End Date (Optional)</label>
              <input
                type="date"
                className="ad-form-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
              <div className="ad-form-hint">Leave blank for continuous run until budget depleted.</div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: Creative & Review */}
      {currentStep === 4 && (
        <div className="ad-form-card">
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 6px', color: 'var(--ad-text-main)' }}>
            Step 4: Creative Asset & Campaign Review
          </h2>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 24px' }}>
            Upload your ad creative now or save as draft and upload later from the campaign details page.
          </p>

          {/* Creative upload box */}
          <div className="ad-form-group">
            <label className="ad-form-label">Creative Media File (Images, Videos, or MP3 Audio)</label>
            <label className="ad-upload-dropzone" style={{ display: 'block' }}>
              <input
                type="file"
                accept={CREATIVE_UPLOAD_ACCEPT}
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    const file = e.target.files[0];
                    const validationError = validateSelectedCreativeFile(file);
                    if (validationError) {
                      setFormError(validationError);
                      e.target.value = '';
                      return;
                    }
                    setFormError(null);
                    setCreativeFile(file);
                    if (!creativeName) setCreativeName(file.name.replace(/\.[^/.]+$/, ''));
                  }
                }}
              />
              <svg viewBox="0 0 24 24" className="ad-upload-icon" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              {creativeFile ? (
                <div>
                  <strong style={{ color: 'var(--ad-primary)', display: 'block', fontSize: '1rem' }}>
                    {creativeFile.name}
                  </strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
                    {(creativeFile.size / (1024 * 1024)).toFixed(2)} MB · Click to change file
                  </span>
                </div>
              ) : (
                <div>
                  <strong style={{ display: 'block', fontSize: '1rem', color: 'var(--ad-text-main)', marginBottom: 4 }}>
                    Choose image, video, or MP3 voice-ad file
                  </strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
                    JPG, PNG, WebP for banners · MP4, WebM for reels · MP3 for music audio interstitials (Max 50MB)
                  </span>
                </div>
              )}
            </label>

            {audioPreviewUrl && (
              <div className="ad-audio-upload-preview">
                <div className="ad-audio-upload-preview-header">
                  <span className="ad-creative-audio-badge">MP3 VOICE AD PREVIEW</span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--ad-text-muted)' }}>
                    Recommended: 5–10s clip for music interstitials
                  </span>
                </div>
                <audio controls preload="metadata" src={audioPreviewUrl} style={{ width: '100%' }} />
              </div>
            )}
          </div>

          {creativeFile && (
            <div className="ad-form-grid-2">
              <div className="ad-form-group">
                <label className="ad-form-label">Creative Title</label>
                <input
                  type="text"
                  className="ad-form-input"
                  placeholder="Creative title"
                  value={creativeName}
                  onChange={(e) => setCreativeName(e.target.value)}
                />
              </div>

              <div className="ad-form-group">
                <label className="ad-form-label">
                  Destination URL <span className="required">*</span>
                </label>
                <input
                  type="url"
                  className="ad-form-input"
                  placeholder="https://example.com/promo"
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  required
                />
                <div className="ad-form-hint">Where listeners go when clicking your ad.</div>
              </div>
            </div>
          )}

          {/* Campaign Summary Review */}
          <div style={{ background: 'var(--ad-bg-subtle)', borderRadius: 'var(--ad-radius-md)', padding: 20, margin: '8px 0 0', border: '1px solid var(--ad-border)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 12px', color: 'var(--ad-text-main)' }}>
              Campaign Summary
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, fontSize: '0.85rem' }}>
              <div>
                <span style={{ color: 'var(--ad-text-muted)', display: 'block' }}>Name:</span>
                <strong>{campaignName || '—'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--ad-text-muted)', display: 'block' }}>Objective:</span>
                <strong style={{ textTransform: 'capitalize' }}>{objective.replace(/_/g, ' ')}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--ad-text-muted)', display: 'block' }}>
                  {isSuperAdmin ? 'Reference Budget:' : 'Budget:'}
                </span>
                <strong>{formatMoney(Math.round(parseFloat(budgetMajor || '0') * 100), currency)}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--ad-text-muted)', display: 'block' }}>Placements:</span>
                <strong>{selectedPlacementIds.length} Selected</strong>
              </div>
              {isSuperAdmin && (
                <div>
                  <span style={{ color: 'var(--ad-text-muted)', display: 'block' }}>Billing:</span>
                  <strong style={{ color: '#10B981' }}>Payment exempt</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

          {/* Sticky Wizard Action Footer (visible above player bar on desktop & mobile) */}
          <div className="ad-wizard-footer">
            {formError && (
              <div className="ad-wizard-footer-error" role="alert">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}>
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{formError}</span>
              </div>
            )}

            <div className="ad-wizard-footer-actions">
              {currentStep > 1 ? (
                <button
                  type="button"
                  className="ad-btn ad-btn-secondary"
                  onClick={handlePrevStep}
                  disabled={isSubmitting}
                >
                  ← Back
                </button>
              ) : (
                <span className="ad-wizard-step-hint">Step 1 of 4</span>
              )}

              {currentStep === 1 && (
                <button type="button" className="ad-btn ad-btn-primary" onClick={handleNextStep}>
                  Next: {isSuperAdmin ? 'Reference Budget' : 'Budget & Plan'} →
                </button>
              )}

              {currentStep === 2 && (
                <button type="button" className="ad-btn ad-btn-primary" onClick={handleNextStep}>
                  Next: Placements & Schedule →
                </button>
              )}

              {currentStep === 3 && (
                <button type="button" className="ad-btn ad-btn-primary" onClick={handleNextStep}>
                  Next: Creative & Review →
                </button>
              )}

              {currentStep === 4 && (
                <button
                  type="button"
                  className="ad-btn ad-btn-primary"
                  onClick={handleCreateCampaign}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Creating Campaign...' : 'Create Campaign as Draft'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
