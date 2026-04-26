
import { CloverBankInfo, VendorOffsetAccounts } from './types';

// Placeholder data for Warba Polyclinics.
// This should be updated with actual data.

export const WARBA_BANK_INFO: CloverBankInfo[] = [
    { accountName: "Warba Medical Polyclinic", accountNo: "WARBA-001", activities: "1250", propertyId: "WAR1", country: "01", departments: "115", projectId: "106" },
    { accountName: "Warba Medical Polyclinic", accountNo: "WARBA-002", activities: "1250", propertyId: "WAR1", country: "01", departments: "115", projectId: "106" },
    { accountName: "Warba Medical Polyclinic", accountNo: "011234567890", oldAccountNo: "011234567890", activities: "1250", propertyId: "WAR1", country: "01", departments: "115", projectId: "106" },
];

export const WARBA_VENDOR_OFFSET_ACCOUNTS: VendorOffsetAccounts = {
    "Warba Medical Polyclinic": "60-000001",
};
