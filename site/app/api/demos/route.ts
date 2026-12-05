import { getDemos } from "@/lib/content";

export async function GET() {
  return Response.json({ demos: getDemos() });
}
