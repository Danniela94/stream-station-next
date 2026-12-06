const ss550Filters = [
  { vendorId: 0x0200, productId: 0x1000 },
  { vendorId: 0x0200, productId: 0x3000 },
];

export async function identifySs550() {
  if (!navigator.hid?.requestDevice) {
    throw new Error('WebHID no está disponible en este navegador.');
  }

  const devices = await navigator.hid.requestDevice({ filters: ss550Filters });
  const [device] = devices;
  if (!device) return null;
  if (!device.opened) await device.open();

  const collections = (device.collections || []).map((collection) => ({
    usagePage: collection.usagePage,
    usage: collection.usage,
    inputReports: (collection.inputReports || []).map(summarizeReport),
    outputReports: (collection.outputReports || []).map(summarizeReport),
    featureReports: (collection.featureReports || []).map(summarizeReport),
  }));

  return {
    device,
    vendorId: device.vendorId,
    productId: device.productId,
    productName: device.productName || 'SS-550',
    collections,
  };
}

function summarizeReport(report) {
  return {
    reportId: report.reportId,
    items: (report.items || []).map((item) => ({
      reportSize: item.reportSize,
      reportCount: item.reportCount,
      usagePage: item.usagePage,
      usages: item.usages,
    })),
  };
}
