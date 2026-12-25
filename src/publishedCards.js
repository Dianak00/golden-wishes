import { supabase } from "./lib/supabase";
const BUCKET = "private-products";
const SIGN_SECONDS = 900;
export async function fetchPublishedCards() {
 const { data, error } = await supabase.from("gw_public_cards")
   .select("product_id,slug,title,description,category,audience,format,cover_path,preview_path,preview_type,file_path,file_name,published_at")
   .order("published_at", { ascending: false }).limit(100);
 if (error) throw error;
 if (!data?.length) return [];
 const paths = [...new Set(data.flatMap(row => [row.cover_path,row.preview_path]))];
 const signed = await supabase.storage.from(BUCKET).createSignedUrls(paths,SIGN_SECONDS);
 if (signed.error) throw signed.error;
 const urls = new Map((signed.data || []).filter(x => x.signedUrl && !x.error).map(x => [x.path,x.signedUrl]));
 return data.filter(row => urls.has(row.cover_path) && urls.has(row.preview_path)).map(row => ({
  id: "published-" + row.product_id, title:row.title, description:row.description,
  category:row.category, audience:row.audience, format:row.format, type:"free",
  img:urls.get(row.cover_path), preview:urls.get(row.preview_path),
  previewMime:row.preview_type, filePath:row.file_path, fileName:row.file_name,
  publishedAt:row.published_at, dynamic:true, ready:true
 }));
}
export async function freshPublishedDownload(card) {
 const {data,error} = await supabase.storage.from(BUCKET).createSignedUrl(card.filePath,60,{download:card.fileName});
 if (error || !data?.signedUrl) throw error || new Error("Missing download link");
 return data.signedUrl;
}
