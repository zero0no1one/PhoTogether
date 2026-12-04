import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata={title:'Photogether · Every angle. One album.',description:'Scan, snap, and share photos in one event album.',referrer:'no-referrer'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
