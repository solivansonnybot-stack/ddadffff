import type {Metadata} from 'next';
import { Saira } from 'next/font/google';
import './globals.css';

const saira = Saira({
  subsets: ['latin'],
  variable: '--font-saira',
});

export const metadata: Metadata = {
  title: 'Jarvis AI',
  description: 'A helpful AI assistant powered by Groq and Llama 3.1',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en" className={`${saira.variable}`}>
      <body className="font-saira text-[#E0E0E0] antialiased" suppressHydrationWarning>{children}</body>
    </html>
  );
}
