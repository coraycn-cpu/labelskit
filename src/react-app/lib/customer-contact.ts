const STORAGE_KEY = "labelskit:customer-contact";

export interface CustomerContact {
	contactName: string;
	contactInfo: string;
}

export function loadCustomerContact(): CustomerContact {
	if (typeof localStorage === "undefined") {
		return { contactName: "", contactInfo: "" };
	}
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { contactName: "", contactInfo: "" };
		const parsed = JSON.parse(raw) as Partial<CustomerContact>;
		return {
			contactName:
				typeof parsed.contactName === "string" ? parsed.contactName : "",
			contactInfo:
				typeof parsed.contactInfo === "string" ? parsed.contactInfo : "",
		};
	} catch {
		return { contactName: "", contactInfo: "" };
	}
}

export function saveCustomerContact(next: CustomerContact): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({
				contactName: next.contactName.trim().slice(0, 80),
				contactInfo: next.contactInfo.trim().slice(0, 120),
			}),
		);
	} catch {
		/* ignore storage quota / privacy mode failures */
	}
}
