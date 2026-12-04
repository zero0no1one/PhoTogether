import Studio from '../../studio';
export default async function EventPage({params}:{params:Promise<{token:string}>}){const {token}=await params;return <Studio token={token}/>}
