import React, { useEffect, useState } from 'react';
import { GraduationCap, Plus, RotateCcw, Save, X } from 'lucide-react';
import { EducationTier, MatchWeights, UserProfile } from '../types';
import { DEFAULT_USER_PROFILE } from '../data/defaultProfile';
import { EDUCATION_TIERS } from '../utils/jobFilters';

interface ProfilePageProps {
  profile: UserProfile;
  onUpdateProfile: (next: UserProfile) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [newSkill, setNewSkill] = useState('');
  const [newRole, setNewRole] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const primaryEdu = draft.educations[0];

  const weightSum =
    draft.weights.skills +
    draft.weights.education +
    draft.weights.experience +
    draft.weights.careerRelevance +
    draft.weights.location +
    draft.weights.salary +
    draft.weights.jobType;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile(draft);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const addSkill = () => {
    const val = newSkill.trim();
    if (!val || draft.skills.includes(val)) return;
    setDraft({ ...draft, skills: [...draft.skills, val] });
    setNewSkill('');
  };

  const addRole = () => {
    const val = newRole.trim();
    if (!val || draft.preferredRoles.includes(val)) return;
    setDraft({ ...draft, preferredRoles: [...draft.preferredRoles, val] });
    setNewRole('');
  };

  const updateWeight = (key: keyof MatchWeights, value: number) => {
    setDraft({
      ...draft,
      weights: { ...draft.weights, [key]: value },
    });
  };

  const activeTiers: EducationTier[] =
    draft.educationTiers && draft.educationTiers.length > 0
      ? draft.educationTiers
      : EDUCATION_TIERS;

  const toggleTier = (tier: EducationTier) => {
    const exists = activeTiers.includes(tier);
    const next = exists
      ? activeTiers.filter((t) => t !== tier)
      : [...activeTiers, tier];
    setDraft({
      ...draft,
      educationTiers: next.length > 0 ? next : [tier],
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Profile & Matching Preferences
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Defaulted for MCA (AI & DS) in India—100% editable for any degree, experience, or career path.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDraft(DEFAULT_USER_PROFILE);
              onUpdateProfile(DEFAULT_USER_PROFILE);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Default
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Save className="h-3.5 w-3.5" />
            Save & Recalculate
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          Profile updated! All job match scores and eligibility gates recalculated.
        </div>
      )}

      {/* Multi-Level Education Eligibility Tiers */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Multi-Level Education Eligibility ({activeTiers.length}/4 Enabled)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, educationTiers: [...EDUCATION_TIERS] })}
            className="text-xs font-semibold text-brand-600 hover:underline dark:text-blue-400"
          >
            Enable All 4 Levels
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Select every qualification level you want included in Gov & Private job matching. Listings across all selected levels remain prioritized by your computer, data, and IT skills.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {EDUCATION_TIERS.map((tier) => {
            const selected = activeTiers.includes(tier);
            return (
              <button
                key={tier}
                type="button"
                onClick={() => toggleTier(tier)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'border-brand-600 bg-blue-50 text-brand-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  readOnly
                  className="pointer-events-none h-3.5 w-3.5 rounded border-slate-300 text-brand-600"
                />
                {tier}
              </button>
            );
          })}
        </div>
      </div>

      {/* Personal & Education */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Basic Information
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="col-span-2">
              <span className="text-slate-500">Full Name</span>
              <input
                type="text"
                value={draft.fullName}
                onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label>
              <span className="text-slate-500">City</span>
              <input
                type="text"
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label>
              <span className="text-slate-500">Age (for Gov Gate)</span>
              <input
                type="number"
                value={draft.age}
                onChange={(e) => setDraft({ ...draft, age: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label>
              <span className="text-slate-500">Daily Study Hours</span>
              <input
                type="number"
                min={1}
                max={14}
                value={draft.dailyStudyHours}
                onChange={(e) =>
                  setDraft({ ...draft, dailyStudyHours: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label>
              <span className="text-slate-500">Min Salary (LPA)</span>
              <input
                type="number"
                step={0.5}
                value={draft.minSalaryLpa}
                onChange={(e) =>
                  setDraft({ ...draft, minSalaryLpa: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>
        </div>

        {/* Education Editor */}
        {primaryEdu && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Primary Education (Editable for Any Degree)
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label>
                <span className="text-slate-500">Degree</span>
                <input
                  type="text"
                  value={primaryEdu.degree}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      educations: [
                        { ...primaryEdu, degree: e.target.value },
                        ...draft.educations.slice(1),
                      ],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
              <label>
                <span className="text-slate-500">Graduation Year</span>
                <input
                  type="number"
                  value={primaryEdu.graduationYear}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      educations: [
                        { ...primaryEdu, graduationYear: Number(e.target.value) },
                        ...draft.educations.slice(1),
                      ],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
              <label className="col-span-2">
                <span className="text-slate-500">Specialization</span>
                <input
                  type="text"
                  value={primaryEdu.specialization}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      educations: [
                        { ...primaryEdu, specialization: e.target.value },
                        ...draft.educations.slice(1),
                      ],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
              <label className="col-span-2 inline-flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={primaryEdu.isPursuing}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      educations: [
                        { ...primaryEdu, isPursuing: e.target.checked },
                        ...draft.educations.slice(1),
                      ],
                    })
                  }
                  className="rounded border-slate-300 text-brand-600"
                />
                <span>Currently Pursuing (impacts Gov eligibility gate check)</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Skills Tag Editor */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Skills ({draft.skills.length})
        </h2>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {draft.skills.map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-brand-700 dark:bg-blue-950/60 dark:text-blue-300"
            >
              {skill}
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    skills: draft.skills.filter((s) => s !== skill),
                  })
                }
                aria-label={`Remove ${skill}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            placeholder="Add skill (e.g., Docker, PyTorch, Java)..."
            className="max-w-xs flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="button"
            onClick={addSkill}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Skill
          </button>
        </div>
      </div>

      {/* Preferred Roles & Gov Interests */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Preferred Career Roles ({draft.preferredRoles.length})
          </h2>
          <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            {draft.preferredRoles.map((role) => (
              <span
                key={role}
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {role}
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      preferredRoles: draft.preferredRoles.filter((r) => r !== role),
                    })
                  }
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              placeholder="Add preferred role..."
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={addRole}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
            >
              Add
            </button>
          </div>
        </div>

        {/* Configurable Match Weights */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Deterministic Match Weights
            </h2>
            <span
              className={`text-xs font-bold ${
                weightSum === 100 ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              Sum: {weightSum}%
            </span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {(
              [
                ['skills', 'Skills'],
                ['education', 'Education'],
                ['experience', 'Experience'],
                ['careerRelevance', 'Career Relevance'],
                ['location', 'Location'],
                ['salary', 'Salary'],
                ['jobType', 'Job Type'],
              ] as [keyof MatchWeights, string][]
            ).map(([k, label]) => (
              <div key={k} className="flex items-center justify-between gap-3">
                <span className="w-28 text-slate-600 dark:text-slate-300">{label}</span>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={draft.weights[k]}
                  onChange={(e) => updateWeight(k, Number(e.target.value))}
                  className="flex-1 accent-brand-600"
                />
                <span className="w-9 text-right font-semibold">{draft.weights[k]}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </form>
  );
};
