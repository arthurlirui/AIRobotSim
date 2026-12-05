import { getVideos } from "@/lib/content";

export async function GET() {
  return Response.json({ videos: getVideos() });
}
