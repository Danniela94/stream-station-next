#requires -version 5.1
<#
  Resident Windows HID host for the confirmed Redragon SS-550 (0200:1000).
  It keeps the input reader alive independently of a browser and opens a
  separate write handle only for an explicitly requested image.
#>

$ErrorActionPreference = 'Stop'

$source = @'
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using System.Windows.Forms;

namespace StreamStationNext.Device {
    public static class Ss550ReadHost {
        private const ushort VendorId = 0x0200;
        private const ushort ProductId = 0x1000;
        private const ushort UsagePage = 0xFFA0;
        private const ushort Usage = 0x0001;
        private const uint DigcfPresent = 0x00000002;
        private const uint DigcfDeviceInterface = 0x00000010;
        private const uint GenericRead = 0x80000000;
        private const uint GenericWrite = 0x40000000;
        private const uint ShareRead = 0x00000001;
        private const uint ShareWrite = 0x00000002;
        private const uint OpenExisting = 3;

        [StructLayout(LayoutKind.Sequential)]
        private struct DeviceInterfaceData {
            public int Size;
            public Guid InterfaceClassGuid;
            public int Flags;
            public IntPtr Reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HidAttributes {
            public int Size;
            public ushort VendorId;
            public ushort ProductId;
            public ushort VersionNumber;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HidCaps {
            public ushort Usage;
            public ushort UsagePage;
            public ushort InputReportByteLength;
            public ushort OutputReportByteLength;
            public ushort FeatureReportByteLength;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)] public ushort[] Reserved;
            public ushort NumberLinkCollectionNodes;
            public ushort NumberInputButtonCaps;
            public ushort NumberInputValueCaps;
            public ushort NumberInputDataIndices;
            public ushort NumberOutputButtonCaps;
            public ushort NumberOutputValueCaps;
            public ushort NumberOutputDataIndices;
            public ushort NumberFeatureButtonCaps;
            public ushort NumberFeatureValueCaps;
            public ushort NumberFeatureDataIndices;
        }

        [DllImport("hid.dll")]
        private static extern void HidD_GetHidGuid(out Guid hidGuid);
        [DllImport("hid.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool HidD_GetAttributes(SafeFileHandle device, ref HidAttributes attributes);
        [DllImport("hid.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool HidD_GetPreparsedData(SafeFileHandle device, out IntPtr preparsedData);
        [DllImport("hid.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool HidD_FreePreparsedData(IntPtr preparsedData);
        [DllImport("hid.dll")]
        private static extern int HidP_GetCaps(IntPtr preparsedData, out HidCaps caps);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern void keybd_event(byte virtualKey, byte scan, uint flags, UIntPtr extraInfo);

        [StructLayout(LayoutKind.Sequential)]
        private struct KeyboardInput {
            public ushort VirtualKey;
            public ushort ScanCode;
            public uint Flags;
            public uint Time;
            public UIntPtr ExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MouseInput {
            public int X;
            public int Y;
            public uint Data;
            public uint Flags;
            public uint Time;
            public UIntPtr ExtraInfo;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion {
            [FieldOffset(0)] public KeyboardInput Keyboard;
            [FieldOffset(0)] public MouseInput Mouse;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Input {
            public uint Type;
            public InputUnion Data;
        }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint count, Input[] inputs, int size);

        private static void SendVirtualKey(byte key, bool keyUp) {
            uint flags = keyUp ? 0x0002u : 0u;
            if (key == 0x5b || key == 0x5c || key == 0x2d || key == 0x2e || key == 0x23 || key == 0x24
                || key == 0x21 || key == 0x22 || key == 0x25 || key == 0x26 || key == 0x27 || key == 0x28
                || key == 0x6f || key == 0x90) flags |= 0x0001u;
            Input input = new Input();
            input.Type = 1;
            input.Data.Keyboard.VirtualKey = key;
            input.Data.Keyboard.Flags = flags;
            input.Data.Keyboard.ExtraInfo = UIntPtr.Zero;
            Input[] inputs = new Input[] { input };
            if (SendInput(1, inputs, Marshal.SizeOf(typeof(Input))) != 1) throw new Win32Exception(Marshal.GetLastWin32Error(), "SendInput no pudo enviar una tecla.");
        }

        [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Auto)]
        private static extern IntPtr SetupDiGetClassDevs(ref Guid classGuid, IntPtr enumerator, IntPtr parent, uint flags);
        [DllImport("setupapi.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetupDiEnumDeviceInterfaces(IntPtr deviceInfoSet, IntPtr deviceInfoData, ref Guid interfaceClassGuid, uint memberIndex, ref DeviceInterfaceData deviceInterfaceData);
        [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Auto)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr deviceInfoSet, ref DeviceInterfaceData deviceInterfaceData, IntPtr detailData, uint detailDataSize, out uint requiredSize, IntPtr deviceInfoData);
        [DllImport("setupapi.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetupDiDestroyDeviceInfoList(IntPtr deviceInfoSet);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern SafeFileHandle CreateFile(string fileName, uint desiredAccess, uint shareMode, IntPtr securityAttributes, uint creationDisposition, uint flagsAndAttributes, IntPtr templateFile);
        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool ReadFile(SafeFileHandle file, byte[] buffer, uint bytesToRead, out uint bytesRead, IntPtr overlapped);
        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool WriteFile(SafeFileHandle file, byte[] buffer, uint bytesToWrite, out uint bytesWritten, IntPtr overlapped);

        private static string DevicePath;
        private static SafeFileHandle OutputDevice;
        private static ushort OutputReportBytes;

        private static Exception LastError(string operation) {
            return new Win32Exception(Marshal.GetLastWin32Error(), operation);
        }

        private static void ResetOutputDevice() {
            if (OutputDevice == null) return;
            OutputDevice.Dispose();
            OutputDevice = null;
        }

        private static SafeFileHandle FindDevice(out HidCaps selectedCaps) {
            selectedCaps = new HidCaps();
            int interfaces = 0;
            int details = 0;
            int opened = 0;
            int matchingIds = 0;
            string lastError = "";
            Guid hidGuid;
            HidD_GetHidGuid(out hidGuid);
            IntPtr set = SetupDiGetClassDevs(ref hidGuid, IntPtr.Zero, IntPtr.Zero, DigcfPresent | DigcfDeviceInterface);
            if (set == new IntPtr(-1)) throw LastError("No se pudo enumerar la clase HID.");

            try {
                for (uint index = 0; ; index++) {
                    DeviceInterfaceData interfaceData = new DeviceInterfaceData();
                    interfaceData.Size = Marshal.SizeOf(typeof(DeviceInterfaceData));
                    if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref hidGuid, index, ref interfaceData)) {
                        int error = Marshal.GetLastWin32Error();
                        if (error == 259) break;
                        throw new Win32Exception(error, "No se pudo enumerar una interfaz HID.");
                    }
                    interfaces++;

                    uint required;
                    SetupDiGetDeviceInterfaceDetail(set, ref interfaceData, IntPtr.Zero, 0, out required, IntPtr.Zero);
                    if (required < 8) { lastError = "Tamaño de ruta insuficiente: " + required; continue; }
                    IntPtr detail = Marshal.AllocHGlobal((int)required);
                    try {
                        Marshal.WriteInt32(detail, IntPtr.Size == 8 ? 8 : 6);
                        if (!SetupDiGetDeviceInterfaceDetail(set, ref interfaceData, detail, required, out required, IntPtr.Zero)) { lastError = "SetupDiGetDeviceInterfaceDetail: " + Marshal.GetLastWin32Error(); continue; }
                        details++;
                        string path = Marshal.PtrToStringUni(IntPtr.Add(detail, 4));
                        SafeFileHandle candidate = CreateFile(path, GenericRead, ShareRead | ShareWrite, IntPtr.Zero, OpenExisting, 0, IntPtr.Zero);
                        if (candidate.IsInvalid) { lastError = "CreateFile: " + Marshal.GetLastWin32Error(); candidate.Dispose(); continue; }
                        opened++;

                        HidAttributes attributes = new HidAttributes();
                        attributes.Size = Marshal.SizeOf(typeof(HidAttributes));
                        IntPtr preparsed;
                        if (!HidD_GetAttributes(candidate, ref attributes)) {
                            lastError = "HidD_GetAttributes: " + Marshal.GetLastWin32Error();
                            candidate.Dispose();
                            continue;
                        }
                        if (attributes.VendorId != VendorId || attributes.ProductId != ProductId) { candidate.Dispose(); continue; }
                        matchingIds++;
                        if (!HidD_GetPreparsedData(candidate, out preparsed)) {
                            lastError = "HidD_GetPreparsedData: " + Marshal.GetLastWin32Error();
                            candidate.Dispose();
                            continue;
                        }

                        try {
                            HidCaps caps;
                            if (HidP_GetCaps(preparsed, out caps) < 0
                                || caps.UsagePage != UsagePage || caps.Usage != Usage
                                || caps.InputReportByteLength < 12) {
                                candidate.Dispose();
                                continue;
                            }
                            selectedCaps = caps;
                            DevicePath = path;
                            return candidate;
                        } finally {
                            HidD_FreePreparsedData(preparsed);
                        }
                    } finally {
                        Marshal.FreeHGlobal(detail);
                    }
                }
            } finally {
                SetupDiDestroyDeviceInfoList(set);
            }
            throw new InvalidOperationException("No se encontró la colección SS-550 0xFFA0/0x0001. Interfaces=" + interfaces + ", detalles=" + details + ", abiertos=" + opened + ", VID/PID=" + matchingIds + ", último error=" + lastError);
        }

        private static void Emit(string json) {
            Console.WriteLine(json);
            Console.Out.Flush();
        }

        private static void WriteReportBatch(string request) {
            const int prefixLength = 11;
            int separator = request.IndexOf(':', prefixLength);
            if (separator < 0) throw new FormatException("Solicitud de escritura incompleta.");
            string id = request.Substring(prefixLength, separator - prefixLength);
            byte[] reports = Convert.FromBase64String(request.Substring(separator + 1));
            if (reports.Length == 0 || reports.Length % OutputReportBytes != 0)
                throw new InvalidOperationException("El lote no coincide con el tamaño de informe HID de salida.");
            if (OutputDevice == null || OutputDevice.IsInvalid || OutputDevice.IsClosed) {
                OutputDevice = CreateFile(DevicePath, GenericWrite, ShareRead | ShareWrite, IntPtr.Zero, OpenExisting, 0, IntPtr.Zero);
                if (OutputDevice.IsInvalid) throw LastError("No se pudo abrir la ruta de salida HID del SS-550.");
            }
            byte[] report = new byte[OutputReportBytes];
            for (int offset = 0; offset < reports.Length; offset += OutputReportBytes) {
                Buffer.BlockCopy(reports, offset, report, 0, OutputReportBytes);
                if (report[0] != 0) throw new InvalidOperationException("El ID del informe HID de salida no es 0.");
                uint written;
                if (!WriteFile(OutputDevice, report, (uint)report.Length, out written, IntPtr.Zero)) {
                    Exception error = LastError("Falló WriteFile al enviar el informe HID.");
                    ResetOutputDevice();
                    throw error;
                }
                if (written != (uint)report.Length) {
                    ResetOutputDevice();
                    throw new IOException("WriteFile envió un informe HID incompleto.");
                }
            }
            Emit("{\"event\":\"writeResult\",\"id\":\"" + id + "\",\"ok\":true}");
        }

        private static void SendShortcut(string value) {
            string[] parts = value.Split(',');
            if (parts.Length < 1 || parts.Length > 5) throw new FormatException("Atajo no válido.");
            byte[] keys = new byte[parts.Length];
            for (int index = 0; index < parts.Length; index++) keys[index] = byte.Parse(parts[index]);
            // Keep modifiers held, but tap the final key. Alt+numpad codes need each
            // digit to be pressed and released separately while Alt remains down.
            int modifierCount = keys.Length - 1;
            int pressedModifiers = 0;
            try {
                for (; pressedModifiers < modifierCount; pressedModifiers++) SendVirtualKey(keys[pressedModifiers], false);
                if (keys[0] == 0x12 && modifierCount == 1 && keys[modifierCount] >= 0x60 && keys[modifierCount] <= 0x69) {
                    for (int index = modifierCount; index < keys.Length; index++) {
                        SendVirtualKey(keys[index], false);
                        Thread.Sleep(35);
                        SendVirtualKey(keys[index], true);
                    }
                } else {
                    SendVirtualKey(keys[keys.Length - 1], false);
                    Thread.Sleep(45);
                    SendVirtualKey(keys[keys.Length - 1], true);
                }
            } finally {
                for (int index = pressedModifiers - 1; index >= 0; index--) SendVirtualKey(keys[index], true);
            }
        }

        private static void WriteAction(string request) {
            int first = request.IndexOf(':', 7);
            int second = first < 0 ? -1 : request.IndexOf(':', first + 1);
            if (first < 0 || second < 0) throw new FormatException("Solicitud de acción incompleta.");
            string id = request.Substring(7, first - 7);
            string kind = request.Substring(first + 1, second - first - 1);
            string value = Encoding.UTF8.GetString(Convert.FromBase64String(request.Substring(second + 1)));
            try {
                if (kind == "keys") SendKeys.SendWait(value);
                else if (kind == "shortcut") SendShortcut(value);
                else if (kind == "media") {
                    byte key = byte.Parse(value);
                    keybd_event(key, 0, 0, UIntPtr.Zero);
                    Thread.Sleep(20);
                    keybd_event(key, 0, 2, UIntPtr.Zero);
                } else throw new InvalidOperationException("Acción residente no compatible.");
                Emit("{\"event\":\"actionResult\",\"id\":\"" + id + "\",\"ok\":true}");
            } catch (Exception error) {
                Emit("{\"event\":\"actionResult\",\"id\":\"" + id + "\",\"ok\":false,\"message\":\"" + error.Message.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}");
            }
        }

        public static void Run() {
            // The Node host reads newline-delimited JSON as UTF-8, including localized errors.
            if (Console.IsOutputRedirected) {
                Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
            }
            HidCaps caps;
            SafeFileHandle device = FindDevice(out caps);
            OutputReportBytes = caps.OutputReportByteLength;
            Emit("{\"event\":\"connected\",\"model\":\"SS-550\",\"vid\":512,\"pid\":4096,\"usagePage\":65440,\"usage\":1,\"inputReportBytes\":" + caps.InputReportByteLength + ",\"outputReportBytes\":" + caps.OutputReportByteLength + "}");
            Thread reader = new Thread(delegate() {
                try {
                    using (device) {
                        byte[] report = new byte[caps.InputReportByteLength];
                        while (true) {
                            uint received;
                            if (!ReadFile(device, report, (uint)report.Length, out received, IntPtr.Zero)) throw LastError("Falló la lectura HID.");
                            if (received < 12 || report[0] != 0) continue;
                            if (report[1] != 0x41 || report[2] != 0x43 || report[3] != 0x4B
                                || report[4] != 0 || report[5] != 0 || report[6] != 0x4F
                                || report[7] != 0x4B || report[8] != 0 || report[9] != 0) continue;
                            int physicalKey = report[10];
                            byte state = report[11];
                            if (physicalKey < 1 || physicalKey > 15 || state > 1) continue;
                            Emit("{\"event\":\"key\",\"physicalKey\":" + physicalKey + ",\"pressed\":" + (state == 1 ? "true" : "false") + "}");
                        }
                    }
                } catch (Exception error) {
                    Emit("{\"event\":\"error\",\"message\":\"" + error.Message.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}");
                }
            });
            reader.IsBackground = true;
            reader.Start();
            string command;
            while ((command = Console.ReadLine()) != null) {
                command = command.Trim();
                if (String.Equals(command, "exit", StringComparison.OrdinalIgnoreCase)) break;
                if (command.StartsWith("writeBatch:", StringComparison.Ordinal)) {
                    try { WriteReportBatch(command); }
                    catch (Exception error) {
                        int separator = command.IndexOf(':', 11);
                        string id = separator >= 0 ? command.Substring(11, separator - 11) : "";
                        Emit("{\"event\":\"writeResult\",\"id\":\"" + id.Replace("\\", "\\\\").Replace("\"", "\\\"")
                            + "\",\"ok\":false,\"message\":\"" + error.Message.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}");
                    }
                }
                if (command.StartsWith("action:", StringComparison.Ordinal)) {
                    try { WriteAction(command); }
                    catch (Exception error) {
                        Emit("{\"event\":\"actionResult\",\"id\":\"\",\"ok\":false,\"message\":\"" + error.Message.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}");
                    }
                }
            }
            if (OutputDevice != null) OutputDevice.Dispose();
        }
    }
}
'@

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition $source -Language CSharp -ReferencedAssemblies System.dll,System.Windows.Forms.dll,System.Drawing.dll
[StreamStationNext.Device.Ss550ReadHost]::Run()
