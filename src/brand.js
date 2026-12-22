export const APP_NAME = "PharmaTrack";

export const APP_VERSION = "0.1.0";

export const APP_VERSION_LABEL = "Version 0.1.0 - Development";

export const COMPANY = "A Tsikata Raphael Company";

export const DEVELOPER = "Tsikata Raphael";

export const DESCRIPTION =
  "PharmaTrack is a modern pharmacy supply chain and operations management platform designed to streamline pharmaceutical inventory management, stock monitoring, batch tracking, expiry management, dispensing, supplier coordination and operational reporting. Built to support efficient, accurate and accountable pharmacy operations, PharmaTrack provides centralised visibility into pharmaceutical stock, helps reduce inventory discrepancies and supports better decision-making through organised records and real-time operational information. The platform provides role-based workspaces for pharmacy managers and staff, bringing essential pharmacy management and daily operational activities together in one integrated system.";

export const SHORT_DESCRIPTION =
  "PharmaTrack is a modern pharmacy supply chain and operations management platform for inventory, batch tracking, expiry management, dispensing and reporting.";

export function copyrightYear() {
  return new Date().getFullYear();
}

export function copyrightText() {
  return `\u00a9 ${copyrightYear()} Tsikata Raphael. All Rights Reserved. ${COMPANY}.`;
}
