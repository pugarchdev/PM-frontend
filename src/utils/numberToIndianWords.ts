const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  return unit > 0 ? `${TENS[ten]} ${ONES[unit]}` : TENS[ten];
}

function threeDigitToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitToWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';

  const parts: string[] = [];
  const crore = Math.floor(num / 10_000_000);
  const lakh = Math.floor((num % 10_000_000) / 100_000);
  const thousand = Math.floor((num % 100_000) / 1_000);
  const remainder = num % 1_000;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitToWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitToWords(remainder));

  return parts.join(' ').trim();
}

/**
 * Converts a numeric INR amount into Indian Rupee words.
 * Examples:
 * - 0 -> "Zero Rupees Only"
 * - 659.79 -> "Six Hundred Fifty Nine Rupees and Seventy Nine Paise Only"
 */
export function numberToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Zero Rupees Only';
  }

  const rounded = Math.round(amount * 100);
  const rupees = Math.floor(rounded / 100);
  const paise = rounded % 100;

  if (rupees === 0 && paise === 0) {
    return 'Zero Rupees Only';
  }

  const rupeePart = rupees > 0 ? `${integerToIndianWords(rupees)} ${rupees === 1 ? 'Rupee' : 'Rupees'}` : '';
  const paisePart = paise > 0 ? `${twoDigitToWords(paise)} Paise` : '';

  if (rupeePart && paisePart) {
    return `${rupeePart} and ${paisePart} Only`;
  }
  return `${rupeePart || paisePart} Only`;
}
