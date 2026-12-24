# Small companion of the map: tells how long the mouse and keyboard were still, whether the map window is minimised,
# and shows a quiet break reminder. The reminder never takes focus, and moving the mouse over it sends it away.
# in  (stdin, utf-8):  toast<TAB>eyes|move<TAB>title<TAB>text
# out (stdout, ascii): tick <idle seconds> none|min|open   /   seen
param([string]$Title = 'Axon')
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Win {
    [StructLayout(LayoutKind.Sequential)] struct LastInput { public uint size; public uint time; }
    [StructLayout(LayoutKind.Sequential)] public struct Pt { public int x, y; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct Blend { public byte op, flags, alpha, format; }
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput p);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);
    [DllImport("user32.dll")] public static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref Pt pos, ref Pt size, IntPtr src, ref Pt from, int key, ref Blend b, int flags);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);

    public static uint Idle() {
        LastInput l = new LastInput(); l.size = (uint)Marshal.SizeOf(l);
        return GetLastInputInfo(ref l) ? unchecked((uint)Environment.TickCount - l.time) / 1000 : 0;
    }
    public static string State(string title) {
        string best = "none";
        EnumWindows(delegate(IntPtr h, IntPtr l) {
            if (!IsWindowVisible(h)) return true;
            StringBuilder c = new StringBuilder(64); GetClassName(h, c, 64);
            string k = c.ToString();
            if (k != "Chrome_WidgetWin_1" && k != "MozillaWindowClass") return true;
            StringBuilder t = new StringBuilder(256); GetWindowText(h, t, 256);
            if (!t.ToString().StartsWith(title, StringComparison.Ordinal)) return true;
            if (!IsIconic(h)) { best = "open"; return false; }
            best = "min"; return true;
        }, IntPtr.Zero);
        return best;
    }
}

class Toast : Form {
    readonly System.Windows.Forms.Timer clock = new System.Windows.Forms.Timer();
    readonly System.Diagnostics.Stopwatch age = System.Diagnostics.Stopwatch.StartNew();
    readonly Bitmap face; readonly Point start; readonly int hold; Win.Pt at;
    long leaving = -1; int fade; bool gone;
    public event EventHandler Seen;

    public Toast(string kind, string title, string text, int holdMs) {
        hold = holdMs; start = Cursor.Position;
        FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual;
        float k; using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
        face = Draw(kind, title, text, k);
        Rectangle a = Screen.FromPoint(Cursor.Position).WorkingArea;
        at.x = a.Right - face.Width - (int)(8 * k); at.y = a.Bottom - face.Height - (int)(8 * k);
        Location = new Point(at.x, at.y); Size = face.Size;
        clock.Interval = 15; clock.Tick += delegate { Step(); };
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { CreateParams c = base.CreateParams; c.ExStyle |= 0x8 | 0x80 | 0x80000 | 0x8000000; return c; } }
    protected override void OnShown(EventArgs e) { base.OnShown(e); Paint_(0); clock.Start(); }

    static GraphicsPath Round(RectangleF r, float q) {
        GraphicsPath p = new GraphicsPath(); float d = q * 2;
        p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure();
        return p;
    }
    static Bitmap Draw(string kind, string title, string text, float k) {
        int pad = 10, w = 336, h = 74;
        Bitmap b = new Bitmap((int)((w + pad * 2) * k), (int)((h + pad * 2) * k), PixelFormat.Format32bppPArgb);
        using (Graphics g = Graphics.FromImage(b)) {
            g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; g.ScaleTransform(k, k);
            for (int i = 9; i > 0; i--) using (GraphicsPath s = Round(new RectangleF(pad - i, pad - i + 3, w + i * 2, h + i * 2), 14 + i)) using (SolidBrush q = new SolidBrush(Color.FromArgb(7, 0, 0, 0))) g.FillPath(q, s);
            using (GraphicsPath p = Round(new RectangleF(pad + .5f, pad + .5f, w - 1, h - 1), 14)) {
                using (SolidBrush q = new SolidBrush(Color.FromArgb(248, 37, 37, 37))) g.FillPath(q, p);
                using (Pen q = new Pen(Color.FromArgb(255, 58, 58, 58))) g.DrawPath(q, p);
            }
            using (Pen q = new Pen(Color.FromArgb(255, 239, 239, 239), 2f)) {
                q.StartCap = q.EndCap = LineCap.Round; q.LineJoin = LineJoin.Round; float x = pad + 34, y = pad + h / 2f;
                if (kind == "move") {
                    g.DrawEllipse(q, x - 3, y - 16, 6, 6);
                    g.DrawLines(q, new PointF[] { new PointF(x - 8, y - 1), new PointF(x - 3, y - 6), new PointF(x + 2, y - 6), new PointF(x + 6, y - 1), new PointF(x + 10, y - 1) });
                    g.DrawLines(q, new PointF[] { new PointF(x + 1, y - 6), new PointF(x - 1, y + 3), new PointF(x + 5, y + 8), new PointF(x + 6, y + 15) });
                    g.DrawLines(q, new PointF[] { new PointF(x - 1, y + 3), new PointF(x - 4, y + 9), new PointF(x - 9, y + 14) });
                } else {
                    using (GraphicsPath p = new GraphicsPath()) { p.AddBezier(x - 15, y, x - 8, y - 12, x + 8, y - 12, x + 15, y); p.AddBezier(x + 15, y, x + 8, y + 12, x - 8, y + 12, x - 15, y); p.CloseFigure(); g.DrawPath(q, p); }
                    g.DrawEllipse(q, x - 4, y - 4, 8, 8);
                }
            }
            using (StringFormat f = new StringFormat()) {
                f.Trimming = StringTrimming.EllipsisCharacter;
                using (Font n = new Font("Segoe UI Semibold", 15f, GraphicsUnit.Pixel)) using (SolidBrush q = new SolidBrush(Color.FromArgb(239, 239, 239))) g.DrawString(title, n, q, new RectangleF(pad + 64, pad + 15, w - 76, 22), f);
                using (Font n = new Font("Segoe UI", 13f, GraphicsUnit.Pixel)) using (SolidBrush q = new SolidBrush(Color.FromArgb(178, 178, 178))) g.DrawString(text, n, q, new RectangleF(pad + 64, pad + 37, w - 76, 22), f);
            }
        }
        return b;
    }
    void Paint_(double o) {
        IntPtr screen = Win.GetDC(IntPtr.Zero), dc = Win.CreateCompatibleDC(screen), bmp = face.GetHbitmap(Color.FromArgb(0)), old = Win.SelectObject(dc, bmp);
        Win.Pt size = new Win.Pt(), from = new Win.Pt(); size.x = face.Width; size.y = face.Height;
        Win.Blend b = new Win.Blend(); b.alpha = (byte)(255 * Math.Max(0, Math.Min(1, o))); b.format = 1;
        Win.UpdateLayeredWindow(Handle, screen, ref at, ref size, dc, ref from, 0, ref b, 2);
        Win.SelectObject(dc, old); Win.DeleteObject(bmp); Win.DeleteDC(dc); Win.ReleaseDC(IntPtr.Zero, screen);
    }
    void Leave_(int ms) { if (leaving >= 0) return; leaving = age.ElapsedMilliseconds; fade = ms; }
    void Step() {
        if (gone) return;
        long t = age.ElapsedMilliseconds;
        Point c = Cursor.Position;
        Rectangle r = new Rectangle(at.x + 6, at.y + 6, face.Width - 12, face.Height - 12);
        if (leaving < 0 && t > 350 && r.Contains(c) && Math.Abs(c.X - start.X) + Math.Abs(c.Y - start.Y) > 3) {
            Win.SetWindowLong(Handle, -20, Win.GetWindowLong(Handle, -20) | 0x20);      // clicks go to what is underneath
            Leave_(180); if (Seen != null) Seen(this, EventArgs.Empty);
        }
        if (t > 250 + hold) Leave_(900);
        double o = Math.Min(1, t / 250.0);
        if (leaving >= 0) o *= 1 - (t - leaving) / (double)fade;
        else if (t > 300 && clock.Interval != 60) clock.Interval = 60;                    // still picture: look around less often
        if (leaving >= 0 && clock.Interval != 15) clock.Interval = 15;
        if (leaving >= 0 && t - leaving >= fade) { gone = true; clock.Stop(); Close(); Dispose(); return; }
        if (leaving >= 0 || t < 330) Paint_(o);
    }
    protected override void Dispose(bool d) { if (d) { clock.Dispose(); face.Dispose(); } base.Dispose(d); }
}

public static class AxonHelper {
    static Toast now; static TextWriter o;
    static void Say(string s) { try { o.WriteLine(s); o.Flush(); } catch { Application.Exit(); } }
    public static void Run(string title) {
        try { Win.SetProcessDPIAware(); } catch { }
        o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        Control post = new Control(); IntPtr force = post.Handle;
        Thread read = new Thread(delegate() {
            StreamReader i = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); string l;
            while ((l = i.ReadLine()) != null) {
                string[] p = l.Split('\t');
                if (p.Length < 4 || p[0] != "toast") continue;
                post.BeginInvoke((MethodInvoker)delegate {
                    if (now != null && !now.IsDisposed) { now.Close(); now.Dispose(); }
                    now = new Toast(p[1], p[2], p[3], 7000); now.Seen += delegate { Say("seen"); }; now.Show();
                });
            }
            post.BeginInvoke((MethodInvoker)delegate { Application.Exit(); });            // the map is gone
        });
        read.IsBackground = true; read.Start();
        System.Windows.Forms.Timer t = new System.Windows.Forms.Timer(); t.Interval = 1000;
        t.Tick += delegate { Say("tick " + Win.Idle() + " " + Win.State(title)); };
        t.Start(); Application.Run();
    }
}
'@
[AxonHelper]::Run($Title)
