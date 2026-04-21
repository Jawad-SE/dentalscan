import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const MAX_CONTENT_LEN = 2000;

const subscribers = new Map<string, Set<ReadableStreamDefaultController<string>>>();

function addSubscriber(
  threadId: string,
  controller: ReadableStreamDefaultController<string>
) {
  if (!subscribers.has(threadId)) {
    subscribers.set(threadId, new Set());
  }
  subscribers.get(threadId)!.add(controller);
}

function removeSubscriber(
  threadId: string,
  controller: ReadableStreamDefaultController<string>
) {
  const set = subscribers.get(threadId);
  if (!set) return;
  set.delete(controller);
  if (set.size === 0) {
    subscribers.delete(threadId);
  }
}

function broadcastMessage(threadId: string, payload: unknown) {
  const set = subscribers.get(threadId);
  if (!set) return;

  const data = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;

  for (const controller of set) {
    try {
      controller.enqueue(data);
    } catch {
      // dead connection
    }
  }
}

async function getOrCreateThreadForScan(scanId: string) {
  const scan = await prisma.scan.findUnique({
    where: { id: scanId },
    select: { id: true, patientId: true, clinicId: true },
  });

  if (!scan) return null;

  return prisma.thread.upsert({
    where: { scanId },
    update: {},
    create: {
      scanId,
      patientId: scan.patientId,
      clinicId: scan.clinicId,
    },
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const threadId = searchParams.get("threadId");
  const scanId = searchParams.get("scanId");
  const stream = searchParams.get("stream") === "true";

  try {
    let resolvedThreadId = threadId;

    if (!resolvedThreadId && scanId) {
      const thread = await getOrCreateThreadForScan(scanId);
      if (!thread) {
        return NextResponse.json({ error: "scan not found" }, { status: 404 });
      }
      resolvedThreadId = thread.id;
    }

    if (!resolvedThreadId) {
      return NextResponse.json(
        { error: "Provide threadId or scanId" },
        { status: 400 }
      );
    }

    // SSE stream branch
    if (stream) {
      const encoder = new TextEncoder();

      const readable = new ReadableStream<Uint8Array>({
        start(controller) {
          const textController = {
            enqueue(chunk: string) {
              controller.enqueue(encoder.encode(chunk));
            },
          } as ReadableStreamDefaultController<string>;

          addSubscriber(resolvedThreadId!, textController);

          textController.enqueue(
            `event: ready\ndata: ${JSON.stringify({ threadId: resolvedThreadId })}\n\n`
          );

          const heartbeat = setInterval(() => {
            try {
              textController.enqueue(`: keepalive\n\n`);
            } catch {
              clearInterval(heartbeat);
              removeSubscriber(resolvedThreadId!, textController);
            }
          }, 25000);

          const cleanup = () => {
            clearInterval(heartbeat);
            removeSubscriber(resolvedThreadId!, textController);
            try {
              controller.close();
            } catch {}
          };

          // @ts-expect-error custom property for cancel cleanup
          textController._cleanup = cleanup;
        },
        cancel() {
          const set = subscribers.get(resolvedThreadId!);
          if (!set) return;
          for (const item of set) {
            // @ts-expect-error custom property for cancel cleanup
            item._cleanup?.();
          }
        },
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const messages = await prisma.message.findMany({
      where: { threadId: resolvedThreadId },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ threadId: resolvedThreadId, messages });
  } catch (err) {
    console.error("[/api/messaging] GET error", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      threadId?: string;
      scanId?: string;
      content?: string;
      sender?: string;
    };

    const content = (body.content ?? "").trim();
    const sender = body.sender === "dentist" ? "dentist" : "patient";

    if (!content) {
      return NextResponse.json({ error: "content is required" }, { status: 400 });
    }

    if (content.length > MAX_CONTENT_LEN) {
      return NextResponse.json(
        { error: `content exceeds ${MAX_CONTENT_LEN} chars` },
        { status: 413 }
      );
    }

    let threadId = body.threadId;
    if (!threadId) {
      if (!body.scanId) {
        return NextResponse.json(
          { error: "threadId or scanId required" },
          { status: 400 }
        );
      }

      const thread = await getOrCreateThreadForScan(body.scanId);
      if (!thread) {
        return NextResponse.json({ error: "scan not found" }, { status: 404 });
      }
      threadId = thread.id;
    }

    const [message] = await prisma.$transaction([
      prisma.message.create({
        data: { threadId, content, sender },
      }),
      prisma.thread.update({
        where: { id: threadId },
        data: { updatedAt: new Date() },
      }),
    ]);

    broadcastMessage(threadId, message);

    return NextResponse.json({ ok: true, threadId, message });
  } catch (err) {
    console.error("[/api/messaging] POST error", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}