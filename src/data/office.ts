export const OFFICE_ADDRESS = 'اصفهان، بلوار وحید، خیابان خاقانی، نبش بن‌بست گلنار (۳۹)، ساختمان سپنتا';
export const OFFICE_CONTACTS = [
  { name: 'آقای خجسته', phone: '+989134605450', display: '+98 913 460 5450' },
  { name: 'آقای احمدی', phone: '+989139760156', display: '09139760156' },
] as const;
export function normalizeBrand(text: string): string {
  return text.replace(/(?<!دپارتمان )املاک سپنتا/g, 'دپارتمان املاک سپنتا');
}
