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
