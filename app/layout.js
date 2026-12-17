import "./globals.css";

export const metadata = {
  title: "Fairway Club",
  description: "Play 3D golf, practice the course, or join your friends for a guest match.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      {/* Browser extensions can add body attributes before hydration (e.g. cz-shortcut-listen).
          Limit suppression to this element; child components retain hydration checks. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>{children}</body>
    </html>
  );
}
