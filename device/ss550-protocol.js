import { SS550_CONFIRMED_DEVICE, SS550_PHYSICAL_KEY_BY_INPUT_CODE } from './ss550-layout.js';

const reportSignature = [0x41, 0x43, 0x4b, 0x00, 0x00, 0x4f, 0x4b, 0x00, 0x00];
const commandPrefix = [0x43, 0x52, 0x54, 0x00, 0x00];
const reportPayloadBytes = 512;
const windowsHidReportIdBytes = 1;

function asBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError('Expected Uint8Array or ArrayBuffer.');
}

// USB transfer shape from the SS-550-specific Redragon community driver.
// Commands have a five-byte CRT prefix and a 512-byte zero-padded payload.
export function createSs550CommandPacket(commandData) {
  const data = asBytes(commandData);
  if (data.length > reportPayloadBytes) throw new RangeError('SS-550 command payload exceeds 512 bytes.');
  const packet = new Uint8Array(commandPrefix.length + reportPayloadBytes);
  packet.set(commandPrefix, 0);
  packet.set(data, commandPrefix.length);
  return packet;
}

// Windows HID APIs include a leading report-ID byte in their report buffer.
// The connected device has report ID 0 and 512 bytes of data via WebHID, so
// this candidate buffer is 513 bytes total. It is an encoder only; the target
// SS-550 output path has not yet been verified on hardware.
export function createSs550WindowsHidReportCandidate(reportData) {
  const data = asBytes(reportData);
  if (data.length > reportPayloadBytes) throw new RangeError('SS-550 HID report data exceeds 512 bytes.');
  const report = new Uint8Array(windowsHidReportIdBytes + reportPayloadBytes);
  report[0] = SS550_CONFIRMED_DEVICE.outputReportId;
  report.set(data, windowsHidReportIdBytes);
  return report;
}

export function createSs550WindowsHidCommandReportCandidate(commandData) {
  const data = asBytes(commandData);
  if (data.length > reportPayloadBytes - commandPrefix.length) {
    throw new RangeError('SS-550 command data exceeds the 512-byte HID report body.');
  }
  const body = new Uint8Array(reportPayloadBytes);
  body.set(commandPrefix, 0);
  body.set(data, commandPrefix.length);
  return createSs550WindowsHidReportCandidate(body);
}

// Image bytes are sent as raw, unprefixed 512-byte chunks, zero-padded at the end.
export function createSs550ImageDataPackets(imageBytes) {
  const image = asBytes(imageBytes);
  const packets = [];
  for (let offset = 0; offset < image.length; offset += reportPayloadBytes) {
    const packet = new Uint8Array(reportPayloadBytes);
    packet.set(image.subarray(offset, offset + reportPayloadBytes));
    packets.push(packet);
  }
  return packets;
}

export function createSs550WindowsHidImageDataReportCandidates(imageBytes) {
  return createSs550ImageDataPackets(imageBytes).map(createSs550WindowsHidReportCandidate);
}

// Set one key face: BAT header, JPEG chunks, then STP commit.
// Accept a device image slot explicitly: the transport sequence does not infer
// whether a profile's physical key number needs a layout conversion.
export function createSs550ImageSequence(imageSlot, jpegBytes) {
  const image = asBytes(jpegBytes);
  if (!Number.isInteger(imageSlot) || imageSlot < 1 || imageSlot > 15) throw new RangeError('Image slot must be between 1 and 15.');
  if (!image.length || image.length > 0xffffffff) throw new RangeError('JPEG size is invalid for the SS-550 protocol.');

  const header = new Uint8Array(8);
  header.set([0x42, 0x41, 0x54], 0); // BAT
  header[3] = (image.length >>> 24) & 0xff;
  header[4] = (image.length >>> 16) & 0xff;
  header[5] = (image.length >>> 8) & 0xff;
  header[6] = image.length & 0xff;
  header[7] = imageSlot;

  return [
    createSs550CommandPacket(header),
    ...createSs550ImageDataPackets(image),
    createSs550CommandPacket(new Uint8Array([0x53, 0x54, 0x50, 0x00, 0x00])), // STP
  ];
}

// Windows HID framing candidate for the same BAT/JPEG/STP sequence.
export function createSs550WindowsHidImageSequenceCandidate(imageSlot, jpegBytes) {
  const image = asBytes(jpegBytes);
  if (!Number.isInteger(imageSlot) || imageSlot < 1 || imageSlot > 15) throw new RangeError('Image slot must be between 1 and 15.');
  if (!image.length || image.length > 0xffffffff) throw new RangeError('JPEG size is invalid for the SS-550 protocol.');

  const header = new Uint8Array(8);
  header.set([0x42, 0x41, 0x54], 0);
  header[3] = (image.length >>> 24) & 0xff;
  header[4] = (image.length >>> 16) & 0xff;
  header[5] = (image.length >>> 8) & 0xff;
  header[6] = image.length & 0xff;
  header[7] = imageSlot;

  return [
    createSs550WindowsHidCommandReportCandidate(header),
    ...createSs550WindowsHidImageDataReportCandidates(image),
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x53, 0x54, 0x50, 0x00, 0x00])),
  ];
}

// Each input sequence comes from createSs550WindowsHidImageSequenceCandidate.
// For a page flip keep every BAT + JPEG, but only the last STP. Splitting the
// native write to bound its size must not introduce an intermediate refresh.
export function* ss550ImageBatches(sequences, maxReports = 512, singleRefresh = false) {
  let reports = [];
  let keys = [];
  for (const [index, sequence] of sequences.entries()) {
    const part = singleRefresh && index < sequences.length - 1
      ? sequence.reports.slice(0, -1) : sequence.reports;
    if (keys.length && reports.length + part.length > maxReports) {
      yield { keys, reports };
      reports = [];
      keys = [];
    }
    keys.push(sequence.physicalKey);
    reports.push(...part);
  }
  if (keys.length) yield { keys, reports };
}

export function createSs550WakeClearBrightnessSequence(brightnessPercent) {
  if (!Number.isFinite(brightnessPercent) || brightnessPercent < 0 || brightnessPercent > 100) {
    throw new RangeError('Brightness must be between 0 and 100.');
  }
  const brightness = Math.trunc(brightnessPercent * 0.64);
  return [
    createSs550CommandPacket(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00])), // DIS
    createSs550CommandPacket(new Uint8Array([0x43, 0x4c, 0x45, 0x00, 0x00, 0x00, 0xff])), // CLE all
    createSs550CommandPacket(new Uint8Array([0x4c, 0x49, 0x47, 0x00, 0x00, brightness])), // LIG
  ];
}

export function createSs550WindowsHidWakeClearBrightnessSequenceCandidate(brightnessPercent) {
  if (!Number.isFinite(brightnessPercent) || brightnessPercent < 0 || brightnessPercent > 100) {
    throw new RangeError('Brightness must be between 0 and 100.');
  }
  const brightness = Math.trunc(brightnessPercent * 0.64);
  return [
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00])),
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x43, 0x4c, 0x45, 0x00, 0x00, 0x00, 0xff])),
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x4c, 0x49, 0x47, 0x00, 0x00, brightness])),
  ];
}

export function createSs550BrightnessSequence(brightnessPercent) {
  if (!Number.isFinite(brightnessPercent) || brightnessPercent < 0 || brightnessPercent > 100) {
    throw new RangeError('Brightness must be between 0 and 100.');
  }
  const brightness = Math.trunc(brightnessPercent * 0.64);
  return [
    createSs550CommandPacket(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00])), // DIS / wake display
    createSs550CommandPacket(new Uint8Array([0x4c, 0x49, 0x47, 0x00, 0x00, brightness])), // LIG
  ];
}

export function createSs550WindowsHidBrightnessSequenceCandidate(brightnessPercent) {
  if (!Number.isFinite(brightnessPercent) || brightnessPercent < 0 || brightnessPercent > 100) {
    throw new RangeError('Brightness must be between 0 and 100.');
  }
  const brightness = Math.trunc(brightnessPercent * 0.64);
  return [
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00])),
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x4c, 0x49, 0x47, 0x00, 0x00, brightness])),
  ];
}

export function createSs550WindowsHidWakeDisplayCandidate() {
  return [createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00]))]; // DIS / wake display
}

export function createSs550ClearAllSequence() {
  return [
    createSs550CommandPacket(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00])), // DIS
    createSs550CommandPacket(new Uint8Array([0x43, 0x4c, 0x45, 0x00, 0x00, 0x00, 0xff])), // CLE all
  ];
}

export function createSs550WindowsHidClearAllSequenceCandidate() {
  return [
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x44, 0x49, 0x53, 0x00, 0x00])),
    createSs550WindowsHidCommandReportCandidate(new Uint8Array([0x43, 0x4c, 0x45, 0x00, 0x00, 0x00, 0xff])),
  ];
}

// Verified read-only on SS-550 0200:1000. Unknown reports remain undecoded.
export function decodeSs550InputReport({ vendorId, productId, reportId, bytes }) {
  if (vendorId !== SS550_CONFIRMED_DEVICE.vendorId
    || productId !== SS550_CONFIRMED_DEVICE.productId
    || reportId !== SS550_CONFIRMED_DEVICE.inputReportId
    || !bytes
    || bytes.length < 11) return null;
  if (!reportSignature.every((value, index) => bytes[index] === value)) return null;

  const physicalKey = SS550_PHYSICAL_KEY_BY_INPUT_CODE[bytes[9]];
  const pressed = bytes[10];
  if (!physicalKey || (pressed !== 0x00 && pressed !== 0x01)) return null;
  return { physicalKey, keyCode: bytes[9], pressed: pressed === 0x01 };
}
