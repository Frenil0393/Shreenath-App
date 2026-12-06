import { DEFAULT_TEMPLATES, type MessageTemplate, type RecordType } from '../types';

export const formatMessageDate = (raw?: string): string => {
	if (!raw) {
		return '';
	}

	const trimmed = raw.trim();
	if (!trimmed) {
		return '';
	}

	const isoDateMatch = trimmed.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/);
	if (isoDateMatch) {
		const [, year, month, day] = isoDateMatch;
		return `${day}-${month}-${year}`;
	}

	const isoDateTimeMatch = trimmed.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})[T\s]/);
	if (isoDateTimeMatch) {
		const [, year, month, day] = isoDateTimeMatch;
		return `${day}-${month}-${year}`;
	}

	const parsed = new Date(trimmed);
	if (!Number.isNaN(parsed.getTime())) {
		const day = String(parsed.getDate()).padStart(2, '0');
		const month = String(parsed.getMonth() + 1).padStart(2, '0');
		const year = parsed.getFullYear();
		return `${day}-${month}-${year}`;
	}

	return trimmed;
};

export interface TemplateVariableChip {
	token: string;
	label: string;
	hint?: string;
}

export const TEMPLATE_VARIABLES: TemplateVariableChip[] = [
	{ token: '[Client Name]', label: 'Client Name' },
	{ token: '[Vehicle Number]', label: 'Vehicle No.' },
	{ token: '[Expiry Date]', label: 'Expiry Date' },
	{ token: '[Amount]', label: 'Amount (₹)' },
	{ token: '[Company Signature]', label: 'Signature' },
];

export const TEMPLATE_CATEGORY_META: Array<{
	id: RecordType;
	label: string;
	gujLabel: string;
}> = [
	{ id: 'insurance', label: 'Insurance', gujLabel: 'વીમો' },
	{ id: 'puc', label: 'PUC', gujLabel: 'PUC' },
	{ id: 'fitness', label: 'Fitness', gujLabel: 'ફિટનેસ' },
	{ id: 'registration', label: 'Registration', gujLabel: 'રજીસ્ટ્રેશન' },
	{ id: 'pending', label: 'Pending Due', gujLabel: 'બાકી રકમ' },
];

export function resolveMessageTemplate(
	templates: Partial<MessageTemplate> | undefined,
	type: RecordType,
): string {
	return templates?.[type] ?? DEFAULT_TEMPLATES[type] ?? '';
}

export function formatMessagePreviewText({
	template,
	type,
	signature,
	clientName = 'RAMESH PATEL',
	vehicleNumber = 'GJ03AB1234',
	expiryDate = '2026-12-15',
	amount = '1,500',
}: {
	template: string;
	type: RecordType;
	signature: string;
	clientName?: string;
	vehicleNumber?: string;
	expiryDate?: string;
	amount?: string;
}): string {
	const formattedDate = formatMessageDate(expiryDate) || expiryDate;
	return (template || DEFAULT_TEMPLATES[type] || '')
		.split('[Client Name]')
		.join(clientName)
		.split('[Vehicle Number]')
		.join(vehicleNumber)
		.split('[Expiry Date]')
		.join(formattedDate)
		.split('[Due Date]')
		.join(formattedDate)
		.split('[Amount]')
		.join(amount ? `₹${amount}` : '')
		.replace(/\[(?:Company )?Signature\]/g, signature);
}

export function parseWhatsAppInlineSegments(text: string): Array<{ text: string; bold: boolean }> {
	const segments: Array<{ text: string; bold: boolean }> = [];
	const regex = /\*([^*\n]+)\*/g;
	let cursor = 0;
	let match: RegExpExecArray | null = regex.exec(text);
	while (match) {
		if (match.index > cursor) {
			segments.push({ text: text.slice(cursor, match.index), bold: false });
		}
		segments.push({ text: match[1], bold: true });
		cursor = match.index + match[0].length;
		match = regex.exec(text);
	}
	if (cursor < text.length) {
		segments.push({ text: text.slice(cursor), bold: false });
	}
	return segments;
}
