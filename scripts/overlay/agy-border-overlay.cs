// Antigravity Native Win32 Layered Window Border Overlay v2 (C# 5.0 / .NET Framework 4.x)
// Style A: Sleek 2px Sky-Indigo glass gradient + soft inner glow + discreet bottom-right pill.
// Strictly scoped: never WS_EX_TOPMOST (tracks Z-order directly above target, hides when occluded
// by other apps, and hides automatically when a Chrome window is viewing a different tab).
// Zero-allocation idle: caches bitmap and only repaints on size/state change.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace AgyBorderOverlay
{
    internal static class Native
    {
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        public const int WM_MOUSEACTIVATE = 0x0021;
        public const int WM_NCHITTEST = 0x0084;
        public const int HTTRANSPARENT = -1;
        public const int MA_NOACTIVATE = 3;

        public const int SW_HIDE = 0;
        public const int SW_SHOWNOACTIVATE = 4;

        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int DWMWA_CLOAKED = 14;
        public const byte AC_SRC_OVER = 0x00;
        public const byte AC_SRC_ALPHA = 0x01;
        public const int ULW_ALPHA = 0x00000002;

        public static readonly IntPtr HWND_TOP = IntPtr.Zero;
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_NOZORDER = 0x0004;
        public const uint GW_HWNDPREV = 3;
        public const uint GW_OWNER = 4;
        public const uint GA_ROOTOWNER = 3;

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

        [DllImport("user32.dll")]
        public static extern IntPtr GetAncestor(IntPtr hWnd, uint gaFlags);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowTextLength(IntPtr hWnd);

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int x;
            public int y;
            public POINT(int x, int y) { this.x = x; this.y = y; }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SIZE
        {
            public int cx;
            public int cy;
            public SIZE(int cx, int cy) { this.cx = cx; this.cy = cy; }
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        public struct BLENDFUNCTION
        {
            public byte BlendOp;
            public byte BlendFlags;
            public byte SourceConstantAlpha;
            public byte AlphaFormat;
        }

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        public static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsZoomed(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool UpdateLayeredWindow(
            IntPtr hwnd, IntPtr hdcDst, ref POINT pptDst, ref SIZE psize,
            IntPtr hdcSrc, ref POINT pptSrc, int crKey, ref BLENDFUNCTION pblend, int dwFlags);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern IntPtr CreateCompatibleDC(IntPtr hDC);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll", ExactSpelling = true)]
        public static extern IntPtr SelectObject(IntPtr hDC, IntPtr hObject);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool DeleteObject(IntPtr hObject);
    }

    internal static class JsonUtil
    {
        public static string UnescapeJsonString(string raw)
        {
            if (string.IsNullOrEmpty(raw) || raw.IndexOf('\\') < 0) return raw ?? "";
            StringBuilder sb = new StringBuilder(raw.Length);
            int i = 0;
            while (i < raw.Length)
            {
                char c = raw[i];
                if (c == '\\' && i + 1 < raw.Length)
                {
                    char n = raw[i + 1];
                    switch (n)
                    {
                        case '"': sb.Append('"'); i += 2; break;
                        case '\\': sb.Append('\\'); i += 2; break;
                        case '/': sb.Append('/'); i += 2; break;
                        case 'b': sb.Append('\b'); i += 2; break;
                        case 'f': sb.Append('\f'); i += 2; break;
                        case 'n': sb.Append('\n'); i += 2; break;
                        case 'r': sb.Append('\r'); i += 2; break;
                        case 't': sb.Append('\t'); i += 2; break;
                        case 'u':
                            if (i + 5 < raw.Length)
                            {
                                int code;
                                if (int.TryParse(raw.Substring(i + 2, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out code))
                                {
                                    sb.Append((char)code);
                                    i += 6;
                                    break;
                                }
                            }
                            sb.Append(n);
                            i += 2;
                            break;
                        default:
                            sb.Append(n);
                            i += 2;
                            break;
                    }
                }
                else
                {
                    sb.Append(c);
                    i++;
                }
            }
            return sb.ToString();
        }
    }

    internal static class TabTitleMatcher
    {
        private static readonly string[] BrowserSuffixes = new string[]
        {
            " - Google Chrome",
            " - Microsoft Edge",
            " - Brave",
            " - Mozilla Firefox",
            " - Chromium",
            " - Arc",
            " - Opera",
        };

        private static readonly Regex NotificationPrefixRe = new Regex("^\\(\\d+\\+?\\)\\s*", RegexOptions.Compiled);
        private static readonly Regex WhitespaceRe = new Regex("\\s+", RegexOptions.Compiled);

        public static string Normalize(string title)
        {
            if (string.IsNullOrEmpty(title)) return "";
            string s = title.Trim();
            for (int i = 0; i < BrowserSuffixes.Length; i++)
            {
                int idx = s.LastIndexOf(BrowserSuffixes[i], StringComparison.OrdinalIgnoreCase);
                if (idx > 0)
                {
                    s = s.Substring(0, idx).Trim();
                    break;
                }
            }
            s = NotificationPrefixRe.Replace(s, "");
            s = WhitespaceRe.Replace(s, " ").Trim().ToLowerInvariant();
            return s;
        }

        public static bool TitlesMatch(string windowTitle, string expectedTabTitle)
        {
            string exp = Normalize(expectedTabTitle);
            if (string.IsNullOrEmpty(exp)) return true;
            string cur = Normalize(windowTitle);
            if (string.IsNullOrEmpty(cur)) return false;
            if (cur == exp) return true;
            if (cur.IndexOf(exp, StringComparison.Ordinal) >= 0 || exp.IndexOf(cur, StringComparison.Ordinal) >= 0)
            {
                int shorter = Math.Min(cur.Length, exp.Length);
                if (shorter >= 4) return true;
            }
            // Handle Chrome truncating long tab titles with ellipsis
            int prefixLen = Math.Min(20, Math.Min(cur.Length, exp.Length));
            if (prefixLen >= 12 && cur.Substring(0, prefixLen) == exp.Substring(0, prefixLen))
            {
                return true;
            }
            return false;
        }
    }

    internal sealed class OverlayConfig
    {
        public Color ColorStart;
        public Color ColorEnd;
        public bool ShowBadge;
        public string BadgePos;
        public string DefaultLabel;
        public bool ForegroundOnly;

        public static OverlayConfig LoadFromEnv()
        {
            OverlayConfig cfg = new OverlayConfig();
            cfg.ColorStart = ParseHexColor(Environment.GetEnvironmentVariable("AGY_BORDER_COLOR"), Color.FromArgb(56, 189, 248)); // #38BDF8 Sky
            cfg.ColorEnd = ParseHexColor(Environment.GetEnvironmentVariable("AGY_BORDER_COLOR_END"), Color.FromArgb(99, 102, 241)); // #6366F1 Indigo
            string badgeEnv = Environment.GetEnvironmentVariable("AGY_BORDER_BADGE");
            cfg.ShowBadge = string.IsNullOrEmpty(badgeEnv) || (!badgeEnv.Equals("false", StringComparison.OrdinalIgnoreCase) && badgeEnv != "0");
            string posEnv = Environment.GetEnvironmentVariable("AGY_BORDER_BADGE_POS");
            cfg.BadgePos = string.IsNullOrEmpty(posEnv) ? "bottom-right" : posEnv.Trim().ToLowerInvariant();
            string lblEnv = Environment.GetEnvironmentVariable("AGY_BORDER_LABEL");
            cfg.DefaultLabel = string.IsNullOrEmpty(lblEnv) ? "Antigravity" : lblEnv.Trim();
            string fgEnv = Environment.GetEnvironmentVariable("AGY_BORDER_FOREGROUND_ONLY");
            cfg.ForegroundOnly = !string.IsNullOrEmpty(fgEnv) && (fgEnv.Equals("true", StringComparison.OrdinalIgnoreCase) || fgEnv == "1");
            return cfg;
        }

        public static Color ParseHexColor(string hex, Color fallback)
        {
            if (string.IsNullOrEmpty(hex)) return fallback;
            string s = hex.Trim().TrimStart('#');
            if (s.Length == 6)
            {
                int rgb;
                if (int.TryParse(s, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out rgb))
                {
                    return Color.FromArgb((rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF);
                }
            }
            return fallback;
        }
    }

    internal static class OverlayRenderer
    {
        public static GraphicsPath CreateRoundedRect(RectangleF bounds, float radius)
        {
            GraphicsPath path = new GraphicsPath();
            float r = Math.Max(0f, Math.Min(radius, Math.Min(bounds.Width, bounds.Height) / 2f));
            if (r < 0.5f)
            {
                path.AddRectangle(bounds);
                return path;
            }
            float d = r * 2f;
            path.AddArc(bounds.X, bounds.Y, d, d, 180f, 90f);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270f, 90f);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0f, 90f);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90f, 90f);
            path.CloseFigure();
            return path;
        }

        public static Bitmap RenderFrame(
            int width, int height, bool isMaximized,
            Color colorStart, Color colorEnd,
            bool showBadge, string badgePos, string label)
        {
            Bitmap bmp = new Bitmap(width, height, PixelFormat.Format32bppPArgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
                g.Clear(Color.Transparent);

                // Strictly inside window bounds so it feels embedded & refined (zero outer halo bleed)
                float inset = isMaximized ? 1.5f : 1.5f;
                RectangleF baseRect = new RectangleF(
                    inset,
                    inset,
                    Math.Max(8f, width - inset * 2f),
                    Math.Max(8f, height - inset * 2f)
                );
                float baseRadius = isMaximized ? 0f : 8f;

                // 1. Ultra-soft exponential inner glow (6 feather layers inward, subtle max alpha)
                int[] glowAlphas = new int[] { 6, 10, 15, 22, 32, 46 };
                for (int i = 0; i < glowAlphas.Length; i++)
                {
                    float offset = (glowAlphas.Length - i) * 1.35f;
                    RectangleF gr = RectangleF.Inflate(baseRect, -offset, -offset);
                    if (gr.Width < 12f || gr.Height < 12f) continue;
                    float rad = Math.Max(0f, baseRadius - offset * 0.6f);
                    Color c1 = Color.FromArgb(glowAlphas[i], colorStart);
                    Color c2 = Color.FromArgb(glowAlphas[i], colorEnd);
                    using (GraphicsPath gp = CreateRoundedRect(gr, rad))
                    using (LinearGradientBrush gb = new LinearGradientBrush(
                        new PointF(0f, 0f), new PointF(width, height), c1, c2))
                    using (Pen pen = new Pen(gb, 1.8f))
                    {
                        pen.LineJoin = LineJoin.Round;
                        g.DrawPath(pen, gp);
                    }
                }

                // 2. Crisp 2px primary glass gradient stroke
                using (GraphicsPath mainPath = CreateRoundedRect(baseRect, baseRadius))
                using (LinearGradientBrush strokeBrush = new LinearGradientBrush(
                    new PointF(0f, 0f),
                    new PointF(width, height),
                    Color.FromArgb(228, colorStart),
                    Color.FromArgb(228, colorEnd)))
                using (Pen mainPen = new Pen(strokeBrush, 2.0f))
                {
                    mainPen.LineJoin = LineJoin.Round;
                    g.DrawPath(mainPen, mainPath);
                }

                // 3. Hairline specular inner highlight (1px subtle light edge for glass finish)
                RectangleF specRect = RectangleF.Inflate(baseRect, -1.5f, -1.5f);
                if (specRect.Width > 16f && specRect.Height > 16f)
                {
                    using (GraphicsPath specPath = CreateRoundedRect(specRect, Math.Max(0f, baseRadius - 1f)))
                    using (LinearGradientBrush specBrush = new LinearGradientBrush(
                        new PointF(0f, 0f),
                        new PointF(width, height),
                        Color.FromArgb(72, 240, 249, 255),
                        Color.FromArgb(32, colorEnd)))
                    using (Pen specPen = new Pen(specBrush, 1.0f))
                    {
                        g.DrawPath(specPen, specPath);
                    }
                }

                // 4. Discreet dark-glass pill badge (bottom-right by default, never covers Chrome tab bar or close X)
                if (showBadge && !string.IsNullOrEmpty(label) && width >= 180 && height >= 100)
                {
                    using (Font font = new Font("Segoe UI", 8.0f, FontStyle.Regular, GraphicsUnit.Point))
                    {
                        SizeF textSize = g.MeasureString(label, font);
                        float pillW = Math.Min(width - 36f, textSize.Width + 24f);
                        float pillH = Math.Max(22f, textSize.Height + 6f);
                        float margin = 14f;
                        float pillX;
                        float pillY;

                        if (badgePos == "top-right")
                        {
                            pillX = width - pillW - margin;
                            pillY = 86f; // safely below Chrome tab + URL bar
                        }
                        else if (badgePos == "bottom-left")
                        {
                            pillX = margin;
                            pillY = height - pillH - margin;
                        }
                        else
                        {
                            // bottom-right default
                            pillX = width - pillW - margin;
                            pillY = height - pillH - margin;
                        }

                        if (pillY < 10f) pillY = 10f;
                        if (pillX < 10f) pillX = 10f;

                        RectangleF pillRect = new RectangleF(pillX, pillY, pillW, pillH);

                        // Subtle drop shadow
                        RectangleF shadowRect = new RectangleF(pillX, pillY + 2f, pillW, pillH);
                        using (GraphicsPath shadowPath = CreateRoundedRect(shadowRect, pillH / 2f))
                        using (SolidBrush shadowBrush = new SolidBrush(Color.FromArgb(65, 2, 6, 23)))
                        {
                            g.FillPath(shadowBrush, shadowPath);
                        }

                        using (GraphicsPath pillPath = CreateRoundedRect(pillRect, pillH / 2f))
                        using (LinearGradientBrush pillBg = new LinearGradientBrush(
                            new PointF(pillRect.Left, pillRect.Top),
                            new PointF(pillRect.Right, pillRect.Bottom),
                            Color.FromArgb(214, 15, 23, 42),
                            Color.FromArgb(224, 17, 24, 39)))
                        using (LinearGradientBrush pillBorderBrush = new LinearGradientBrush(
                            new PointF(pillRect.Left, pillRect.Top),
                            new PointF(pillRect.Right, pillRect.Bottom),
                            Color.FromArgb(190, colorStart),
                            Color.FromArgb(190, colorEnd)))
                        using (Pen pillBorder = new Pen(pillBorderBrush, 1.1f))
                        using (SolidBrush dotHalo = new SolidBrush(Color.FromArgb(70, colorStart)))
                        using (SolidBrush dotCore = new SolidBrush(colorStart))
                        using (SolidBrush textBrush = new SolidBrush(Color.FromArgb(238, 241, 245, 249)))
                        {
                            g.FillPath(pillBg, pillPath);
                            g.DrawPath(pillBorder, pillPath);

                            float dotCx = pillRect.Left + 11f;
                            float dotCy = pillRect.Top + pillH / 2f;
                            g.FillEllipse(dotHalo, dotCx - 4.8f, dotCy - 4.8f, 9.6f, 9.6f);
                            g.FillEllipse(dotCore, dotCx - 2.6f, dotCy - 2.6f, 5.2f, 5.2f);

                            StringFormat sf = new StringFormat();
                            sf.Alignment = StringAlignment.Near;
                            sf.LineAlignment = StringAlignment.Center;
                            sf.Trimming = StringTrimming.EllipsisCharacter;
                            sf.FormatFlags = StringFormatFlags.NoWrap;
                            RectangleF textRect = new RectangleF(pillRect.Left + 18f, pillRect.Top - 0.5f, pillRect.Width - 22f, pillRect.Height);
                            g.DrawString(label, font, textBrush, textRect, sf);
                        }
                    }
                }
            }
            return bmp;
        }
    }

    internal sealed class BorderForm : Form
    {
        private readonly OverlayConfig _cfg;
        private readonly System.Windows.Forms.Timer _timer;
        private IntPtr _targetHwnd = IntPtr.Zero;
        private string _activeLabel;
        private string _expectedTitle = "";
        private bool _isBrowser = false;
        private DateTime _hideDeadline = DateTime.MinValue;
        private bool _visibleNow = false;

        // Cached render state to guarantee 0% bitmap allocations during idle ticks
        private int _lastX = int.MinValue;
        private int _lastY = int.MinValue;
        private int _lastW = -1;
        private int _lastH = -1;
        private bool _lastMax = false;
        private string _lastLabel = "";

        public BorderForm(OverlayConfig cfg)
        {
            _cfg = cfg;
            _activeLabel = cfg.DefaultLabel;
            this.FormBorderStyle = FormBorderStyle.None;
            this.ShowInTaskbar = false;
            this.TopMost = false;
            this.StartPosition = FormStartPosition.Manual;
            this.Bounds = new Rectangle(-32000, -32000, 1, 1);

            _timer = new System.Windows.Forms.Timer();
            _timer.Interval = 120; // responsive (~8 Hz), zero repaint when unchanged
            _timer.Tick += OnTick;
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                // Crucially NO WS_EX_TOPMOST so other apps above the target are NEVER covered
                cp.ExStyle |= Native.WS_EX_LAYERED | Native.WS_EX_TRANSPARENT | Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE;
                return cp;
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Native.WM_NCHITTEST)
            {
                m.Result = new IntPtr(Native.HTTRANSPARENT);
                return;
            }
            if (m.Msg == Native.WM_MOUSEACTIVATE)
            {
                m.Result = new IntPtr(Native.MA_NOACTIVATE);
                return;
            }
            base.WndProc(ref m);
        }

        private static string GetWindowTitle(IntPtr hwnd)
        {
            try
            {
                int len = Native.GetWindowTextLength(hwnd);
                if (len <= 0) return "";
                StringBuilder sb = new StringBuilder(len + 2);
                Native.GetWindowText(hwnd, sb, sb.Capacity);
                return sb.ToString();
            }
            catch
            {
                return "";
            }
        }

        private static bool IsWindowCloaked(IntPtr hwnd)
        {
            int cloaked = 0;
            int hr = Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int)));
            return hr == 0 && cloaked != 0;
        }

        private static bool TryGetWindowBounds(IntPtr hwnd, out Native.RECT rect)
        {
            int hr = Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(Native.RECT)));
            if (hr == 0) return true;
            return Native.GetWindowRect(hwnd, out rect);
        }

        private bool IsFullyOccludedByHigherWindow(IntPtr targetHwnd, Native.RECT targetRect)
        {
            IntPtr selfHandle = this.IsHandleCreated ? this.Handle : IntPtr.Zero;
            IntPtr cur = Native.GetWindow(targetHwnd, Native.GW_HWNDPREV);
            int guard = 0;
            while (cur != IntPtr.Zero && guard < 128)
            {
                guard++;
                if (cur != selfHandle && Native.IsWindowVisible(cur) && !Native.IsIconic(cur) && !IsWindowCloaked(cur))
                {
                    // Skip tiny/tool/owned helper windows
                    if (Native.GetWindow(cur, Native.GW_OWNER) == IntPtr.Zero)
                    {
                        Native.RECT r;
                        if (TryGetWindowBounds(cur, out r))
                        {
                            int w = r.Right - r.Left;
                            int h = r.Bottom - r.Top;
                            if (w >= 200 && h >= 150 &&
                                r.Left <= targetRect.Left + 8 &&
                                r.Top <= targetRect.Top + 8 &&
                                r.Right >= targetRect.Right - 8 &&
                                r.Bottom >= targetRect.Bottom - 8)
                            {
                                return true;
                            }
                        }
                    }
                }
                cur = Native.GetWindow(cur, Native.GW_HWNDPREV);
            }
            return false;
        }

        private static IntPtr FindBestWindow(int pid, string processName, IntPtr selfHandle)
        {
            if (pid <= 0 && string.IsNullOrEmpty(processName)) return IntPtr.Zero;

            string resolvedProcName = string.IsNullOrEmpty(processName) ? "" : processName.Trim();
            if (resolvedProcName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && resolvedProcName.Length > 4)
            {
                resolvedProcName = resolvedProcName.Substring(0, resolvedProcName.Length - 4);
            }
            if (string.IsNullOrEmpty(resolvedProcName) && pid > 0)
            {
                try
                {
                    using (Process p = Process.GetProcessById(pid))
                    {
                        resolvedProcName = p.ProcessName;
                    }
                }
                catch { }
            }

            HashSet<uint> siblingPids = new HashSet<uint>();
            if (!string.IsNullOrEmpty(resolvedProcName))
            {
                try
                {
                    Process[] procs = Process.GetProcessesByName(resolvedProcName);
                    for (int i = 0; i < procs.Length; i++)
                    {
                        using (Process p = procs[i])
                        {
                            siblingPids.Add((uint)p.Id);
                        }
                    }
                }
                catch { }
            }

            IntPtr fgHwnd = Native.GetForegroundWindow();
            IntPtr bestHwnd = IntPtr.Zero;
            int bestTier = 0;
            int bestFg = -1;
            long bestArea = -1;

            Native.EnumWindows(delegate(IntPtr h, IntPtr lParam)
            {
                if (h == IntPtr.Zero || h == selfHandle) return true;
                if (!Native.IsWindowVisible(h) || Native.IsIconic(h) || IsWindowCloaked(h)) return true;
                if (Native.GetWindow(h, Native.GW_OWNER) != IntPtr.Zero) return true;

                uint winPid = 0;
                Native.GetWindowThreadProcessId(h, out winPid);
                bool exactPidMatch = (pid > 0 && winPid == (uint)pid);
                bool siblingMatch = (!exactPidMatch && siblingPids.Contains(winPid));
                if (!exactPidMatch && !siblingMatch) return true;

                Native.RECT r;
                if (!Native.GetWindowRect(h, out r)) return true;
                int w = r.Right - r.Left;
                int hgt = r.Bottom - r.Top;
                if (w < 120 || hgt < 80) return true;

                int tier = exactPidMatch ? 2 : 1;
                int isFg = (h == fgHwnd) ? 1 : 0;
                long area = (long)w * (long)hgt;

                if (tier > bestTier ||
                    (tier == bestTier && (isFg > bestFg || (isFg == bestFg && area > bestArea))))
                {
                    bestTier = tier;
                    bestFg = isFg;
                    bestArea = area;
                    bestHwnd = h;
                }
                return true;
            }, IntPtr.Zero);

            return bestHwnd;
        }

        public void ShowForWindow(long hwndVal, int pid, string processName, string label, int ttlMs, bool isBrowser, string expectedTitle)
        {
            if (this.IsDisposed) return;
            IntPtr hwnd = hwndVal > 0 ? new IntPtr(hwndVal) : IntPtr.Zero;
            if (hwnd == IntPtr.Zero || !Native.IsWindow(hwnd))
            {
                IntPtr selfHandle = this.IsHandleCreated ? this.Handle : IntPtr.Zero;
                hwnd = FindBestWindow(pid, processName, selfHandle);
            }
            if (hwnd == IntPtr.Zero || !Native.IsWindow(hwnd))
            {
                HideNow();
                return;
            }
            _targetHwnd = hwnd;
            _activeLabel = string.IsNullOrEmpty(label) ? _cfg.DefaultLabel : label;
            _isBrowser = isBrowser;
            if (isBrowser)
            {
                // Keep previous expectedTitle if this command did not supply a newer one for the same window
                if (!string.IsNullOrEmpty(expectedTitle))
                {
                    _expectedTitle = expectedTitle;
                }
            }
            else
            {
                _expectedTitle = "";
            }
            _hideDeadline = DateTime.UtcNow.AddMilliseconds(Math.Max(500, ttlMs));
            if (!_timer.Enabled) _timer.Start();
            SyncVisualState();
        }

        private void SuspendVisual()
        {
            if (_visibleNow && this.IsHandleCreated)
            {
                Native.ShowWindow(this.Handle, Native.SW_HIDE);
                _visibleNow = false;
            }
        }

        public void HideNow()
        {
            _targetHwnd = IntPtr.Zero;
            _expectedTitle = "";
            _isBrowser = false;
            if (_timer.Enabled) _timer.Stop();
            SuspendVisual();
        }

        private void OnTick(object sender, EventArgs e)
        {
            if (_targetHwnd == IntPtr.Zero || DateTime.UtcNow > _hideDeadline || !Native.IsWindow(_targetHwnd))
            {
                HideNow();
                return;
            }
            SyncVisualState();
        }

        private void AlignZOrderAboveTarget()
        {
            if (!this.IsHandleCreated || _targetHwnd == IntPtr.Zero) return;
            IntPtr prev = Native.GetWindow(_targetHwnd, Native.GW_HWNDPREV);
            if (prev == this.Handle)
            {
                return; // Already sitting immediately above _targetHwnd
            }
            IntPtr insertAfter = (prev == IntPtr.Zero) ? Native.HWND_TOP : prev;
            Native.SetWindowPos(
                this.Handle,
                insertAfter,
                0, 0, 0, 0,
                Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE
            );
        }

        private void SyncVisualState()
        {
            if (_targetHwnd == IntPtr.Zero || !Native.IsWindowVisible(_targetHwnd) || Native.IsIconic(_targetHwnd) || IsWindowCloaked(_targetHwnd))
            {
                SuspendVisual();
                return;
            }

            // Optional strict foreground-only mode
            if (_cfg.ForegroundOnly)
            {
                IntPtr fg = Native.GetForegroundWindow();
                if (fg != _targetHwnd && Native.GetAncestor(fg, Native.GA_ROOTOWNER) != _targetHwnd)
                {
                    SuspendVisual();
                    return;
                }
            }

            // Browser tab gate: hide immediately when user switches to a different Chrome tab!
            if (_isBrowser && !string.IsNullOrEmpty(_expectedTitle))
            {
                string curTitle = GetWindowTitle(_targetHwnd);
                if (!TabTitleMatcher.TitlesMatch(curTitle, _expectedTitle))
                {
                    SuspendVisual();
                    return;
                }
            }

            Native.RECT rect;
            if (!TryGetWindowBounds(_targetHwnd, out rect))
            {
                SuspendVisual();
                return;
            }

            int winW = rect.Right - rect.Left;
            int winH = rect.Bottom - rect.Top;
            if (winW < 40 || winH < 40)
            {
                SuspendVisual();
                return;
            }

            // Hide completely if target is fully covered by another maximized/foreground app
            if (IsFullyOccludedByHigherWindow(_targetHwnd, rect))
            {
                SuspendVisual();
                return;
            }

            bool isMax = Native.IsZoomed(_targetHwnd);
            int outX = rect.Left;
            int outY = rect.Top;
            int outW = winW;
            int outH = winH;

            if (!this.IsHandleCreated) this.CreateHandle();

            bool geometryChanged = (outW != _lastW || outH != _lastH || isMax != _lastMax || _activeLabel != _lastLabel);
            bool positionChanged = (outX != _lastX || outY != _lastY);

            if (!_visibleNow)
            {
                Native.ShowWindow(this.Handle, Native.SW_SHOWNOACTIVATE);
                _visibleNow = true;
                geometryChanged = true; // ensure freshly blitted upon re-show
            }

            if (geometryChanged)
            {
                using (Bitmap bmp = OverlayRenderer.RenderFrame(
                    outW, outH, isMax,
                    _cfg.ColorStart, _cfg.ColorEnd,
                    _cfg.ShowBadge, _cfg.BadgePos, _activeLabel))
                {
                    BlitBitmap(bmp, outX, outY);
                }
                _lastW = outW;
                _lastH = outH;
                _lastMax = isMax;
                _lastLabel = _activeLabel;
                _lastX = outX;
                _lastY = outY;
            }
            else if (positionChanged)
            {
                Native.SetWindowPos(
                    this.Handle, IntPtr.Zero,
                    outX, outY, 0, 0,
                    Native.SWP_NOSIZE | Native.SWP_NOZORDER | Native.SWP_NOACTIVATE
                );
                _lastX = outX;
                _lastY = outY;
            }

            AlignZOrderAboveTarget();
        }

        private void BlitBitmap(Bitmap bmp, int x, int y)
        {
            IntPtr screenDc = Native.GetDC(IntPtr.Zero);
            IntPtr memDc = Native.CreateCompatibleDC(screenDc);
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr oldBitmap = IntPtr.Zero;
            try
            {
                hBitmap = bmp.GetHbitmap(Color.FromArgb(0));
                oldBitmap = Native.SelectObject(memDc, hBitmap);
                Native.SIZE size = new Native.SIZE(bmp.Width, bmp.Height);
                Native.POINT srcPoint = new Native.POINT(0, 0);
                Native.POINT topPos = new Native.POINT(x, y);
                Native.BLENDFUNCTION blend = new Native.BLENDFUNCTION();
                blend.BlendOp = Native.AC_SRC_OVER;
                blend.BlendFlags = 0;
                blend.SourceConstantAlpha = 255;
                blend.AlphaFormat = Native.AC_SRC_ALPHA;
                Native.UpdateLayeredWindow(this.Handle, screenDc, ref topPos, ref size, memDc, ref srcPoint, 0, ref blend, Native.ULW_ALPHA);
            }
            finally
            {
                if (oldBitmap != IntPtr.Zero) Native.SelectObject(memDc, oldBitmap);
                if (hBitmap != IntPtr.Zero) Native.DeleteObject(hBitmap);
                Native.DeleteDC(memDc);
                Native.ReleaseDC(IntPtr.Zero, screenDc);
            }
        }
    }

    internal static class Program
    {
        private static readonly Regex CmdRe = new Regex("\"cmd\"\\s*:\\s*\"([^\"]+)\"", RegexOptions.IgnoreCase);
        private static readonly Regex HwndRe = new Regex("\"hwnd\"\\s*:\\s*(\\d+)", RegexOptions.IgnoreCase);
        private static readonly Regex PidRe = new Regex("\"pid\"\\s*:\\s*(\\d+)", RegexOptions.IgnoreCase);
        private static readonly Regex ProcNameRe = new Regex("\"processName\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"", RegexOptions.IgnoreCase);
        private static readonly Regex TtlRe = new Regex("\"ttlMs\"\\s*:\\s*(\\d+)", RegexOptions.IgnoreCase);
        private static readonly Regex LabelRe = new Regex("\"label\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"", RegexOptions.IgnoreCase);
        private static readonly Regex IsBrowserRe = new Regex("\"isBrowser\"\\s*:\\s*(true|false)", RegexOptions.IgnoreCase);
        private static readonly Regex ExpectedTitleRe = new Regex("\"expectedTitle\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"", RegexOptions.IgnoreCase);

        private static int RunSelfTest(string outFile)
        {
            OverlayConfig cfg = OverlayConfig.LoadFromEnv();

            // 1. JSON unescape safety (Windows paths, unicode escapes, malformed backslashes)
            string u1 = JsonUtil.UnescapeJsonString("C:\\\\Users\\\\Demo \\u00b7 Chrome");
            if (u1 != "C:\\Users\\Demo \u00b7 Chrome")
            {
                if (!string.IsNullOrEmpty(outFile)) File.WriteAllText(outFile, "FAIL_JSON_UNESCAPE");
                return 1;
            }

            // 2. Tab title matcher tests (must hide on different tab!)
            if (!TabTitleMatcher.TitlesMatch("TikTok - Make Your Day - Google Chrome", "TikTok - Make Your Day") ||
                !TabTitleMatcher.TitlesMatch("(3) Inbox - Gmail - Google Chrome", "Inbox - Gmail") ||
                TabTitleMatcher.TitlesMatch("YouTube - Google Chrome", "Facebook Reels") ||
                TabTitleMatcher.TitlesMatch("Antigravity IDE", "TikTok"))
            {
                if (!string.IsNullOrEmpty(outFile)) File.WriteAllText(outFile, "FAIL_TAB_MATCHER");
                return 1;
            }

            // 3. RenderFrame visual geometry: edge opaque, center transparent, bottom-right badge inside bounds
            using (Bitmap b1 = OverlayRenderer.RenderFrame(800, 600, false, cfg.ColorStart, cfg.ColorEnd, true, "bottom-right", "Antigravity · Tab"))
            using (Bitmap b2 = OverlayRenderer.RenderFrame(1920, 1080, true, cfg.ColorStart, cfg.ColorEnd, true, "bottom-right", "Antigravity"))
            using (Bitmap b3 = OverlayRenderer.RenderFrame(400, 300, false, cfg.ColorStart, cfg.ColorEnd, false, "bottom-right", ""))
            {
                bool edgeDrawn = (b1.GetPixel(2, 300).A > 50) && (b2.GetPixel(2, 500).A > 50) && (b3.GetPixel(2, 150).A > 50);
                bool centerClear = (b1.GetPixel(400, 300).A == 0) && (b2.GetPixel(960, 540).A == 0);
                bool topTabBarClear = (b2.GetPixel(960, 18).A == 0); // pill no longer blocks top Chrome tab bar!
                if (!edgeDrawn || !centerClear || !topTabBarClear)
                {
                    if (!string.IsNullOrEmpty(outFile)) File.WriteAllText(outFile, "OVERLAY_SELF_TEST_FAILED");
                    return 1;
                }
            }
            if (!string.IsNullOrEmpty(outFile)) File.WriteAllText(outFile, "OVERLAY_SELF_TEST_OK");
            return 0;
        }

        [STAThread]
        public static int Main(string[] args)
        {
            try { Native.SetProcessDpiAwarenessContext(new IntPtr(-4)); }
            catch { try { Native.SetProcessDPIAware(); } catch { } }

            if (args != null && args.Length > 0 && args[0] == "--self-test")
            {
                string outFile = args.Length > 1 ? args[1] : null;
                return RunSelfTest(outFile);
            }

            Application.EnableVisualStyles();
            OverlayConfig cfg = OverlayConfig.LoadFromEnv();
            BorderForm form = new BorderForm(cfg);
            IntPtr ensureHandle = form.Handle;

            Thread reader = new Thread(delegate()
            {
                try
                {
                    string line;
                    while ((line = Console.In.ReadLine()) != null)
                    {
                        line = line.Trim();
                        if (line.Length == 0) continue;
                        Match cm = CmdRe.Match(line);
                        if (!cm.Success) continue;
                        string cmd = cm.Groups[1].Value.ToLowerInvariant();

                        if (cmd == "quit")
                        {
                            break;
                        }
                        if (cmd == "hide")
                        {
                            try { form.BeginInvoke((MethodInvoker)delegate { form.HideNow(); }); } catch { }
                        }
                        else if (cmd == "show")
                        {
                            Match hm = HwndRe.Match(line);
                            long hwnd = 0;
                            if (hm.Success) long.TryParse(hm.Groups[1].Value, out hwnd);
                            int pid = 0;
                            Match pm = PidRe.Match(line);
                            if (pm.Success) int.TryParse(pm.Groups[1].Value, out pid);
                            string procName = "";
                            Match pnm = ProcNameRe.Match(line);
                            if (pnm.Success) procName = JsonUtil.UnescapeJsonString(pnm.Groups[1].Value);
                            int ttl = 4000;
                            Match tm = TtlRe.Match(line);
                            if (tm.Success) int.TryParse(tm.Groups[1].Value, out ttl);
                            string label = cfg.DefaultLabel;
                            Match lm = LabelRe.Match(line);
                            if (lm.Success) label = JsonUtil.UnescapeJsonString(lm.Groups[1].Value);
                            bool isBrowser = false;
                            Match bm = IsBrowserRe.Match(line);
                            if (bm.Success) isBrowser = bm.Groups[1].Value.Equals("true", StringComparison.OrdinalIgnoreCase);
                            string expectedTitle = "";
                            Match em = ExpectedTitleRe.Match(line);
                            if (em.Success) expectedTitle = JsonUtil.UnescapeJsonString(em.Groups[1].Value);

                            try { form.BeginInvoke((MethodInvoker)delegate { form.ShowForWindow(hwnd, pid, procName, label, ttl, isBrowser, expectedTitle); }); } catch { }
                        }
                    }
                }
                catch { }
                finally
                {
                    try { form.BeginInvoke((MethodInvoker)delegate { form.HideNow(); Application.Exit(); }); } catch { }
                }
            });
            reader.IsBackground = true;
            reader.Start();

            Application.Run(form);
            return 0;
        }
    }
}
