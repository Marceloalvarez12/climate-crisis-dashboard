import { redirect } from "next/navigation"

export function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("codigo")?.trim()
  if (!code || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)) {
    redirect("/#seguimiento")
  }
  redirect("/seguimiento/" + code.toLowerCase())
}
