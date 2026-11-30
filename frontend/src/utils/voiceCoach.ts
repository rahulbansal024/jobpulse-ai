export function getFirstName(fullName?: string): string {
  const first = (fullName || '').trim().split(/\s+/)[0];
  return first || 'Rahul';
}

export function getTimeAwareGreeting(
  fullName?: string,
  now: Date = new Date()
): { shortGreeting: string; headline: string } {
  const firstName = getFirstName(fullName);
  const hour = now.getHours();
  const part =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const shortGreeting = `${part}, ${firstName}`;
  return {
    shortGreeting,
    headline: `${shortGreeting} — ready to crush your next opportunity?`,
  };
}

export function buildOpeningVoiceGreeting(
  fullName?: string,
  roleTitle?: string
): string {
  const firstName = getFirstName(fullName);
  const roleClause = roleTitle ? ` for ${roleTitle}` : '';
  return `Hi ${firstName}, welcome to your mock interview${roleClause}. Let's start with your first question.`;
}

export function speakCoachText(text: string, enabled = true): void {
  if (!enabled || !text.trim()) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser speech synthesis errors when blocked by autoplay policy
  }
}

export function stopCoachSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
