// SS-550 0200:1000 physical coordinates are numbered top-to-bottom,
// left-to-right, matching the local Windows key capture.
export const SS550_GRID = Object.freeze({ columns: 5, rows: 3, keyCount: 15 });

// Read-only descriptor confirmed on the connected Windows SS-550.
export const SS550_CONFIRMED_DEVICE = Object.freeze({
  vendorId: 0x0200,
  productId: 0x1000,
  usagePage: 0xffa0,
  usage: 0x0001,
  inputReportId: 0x00,
  inputReportBytes: 512, // WebHID data bytes; its reportId is separate.
  outputReportId: 0x00,
  outputReportBytes: 512, // WebHID data bytes; Windows HID buffers include the ID byte.
  featureReportBytes: 0,
});

// HID byte 9 code -> physical key number. All 15 codes were observed on hardware.
export const SS550_PHYSICAL_KEY_BY_INPUT_CODE = Object.freeze(
  Object.fromEntries(Array.from({ length: SS550_GRID.keyCount }, (_, index) => [index + 1, index + 1]))
);

// Candidate image-slot order published by the Redragon SS-550 community driver.
// This mapping is kept separate from physical positions until the local output
// protocol and image writes are verified.
const referenceImageSlotByPhysicalKey = [
  null,
  11, 12, 13, 14, 15,
  6, 7, 8, 9, 10,
  1, 2, 3, 4, 5,
];

export function ss550ReferenceImageSlot(physicalKey) {
  if (!Number.isInteger(physicalKey) || physicalKey < 1 || physicalKey > SS550_GRID.keyCount) return null;
  return referenceImageSlotByPhysicalKey[physicalKey];
}
