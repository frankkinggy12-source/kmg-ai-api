export default async (req) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers,
    });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const rawBody = await req.json();

    // 1. ទាញយកសារចុងក្រោយពីគ្រប់ទម្រង់ (messages, contents, message, prompt, text)
    const lastMessages = rawBody.messages?.[rawBody.messages.length - 1]?.content;
    const lastContents = rawBody.contents?.[rawBody.contents.length - 1]?.parts?.[0]?.text;
    let userMessage = "";

    if (typeof lastMessages === "string") {
      userMessage = lastMessages;
    } else if (Array.isArray(lastMessages)) {
      userMessage = lastMessages
        .map((i) => (typeof i === "string" ? i : i.text || ""))
        .join(" ");
    } else if (typeof lastContents === "string") {
      userMessage = lastContents;
    } else {
      userMessage = String(rawBody.message || rawBody.prompt || rawBody.text || "");
    }

    const lowerMsg = userMessage.trim().toLowerCase();

    // 2. ពិនិត្យមើលថាតើអ្នកប្រើចង់បង្កើតរូបភាពឬទេ (ខ្មែរ អង់គ្លេស)
    const isImageRequest =
      lowerMsg.startsWith("/image") ||
      lowerMsg.startsWith("/imagine") ||
      /\b(generate|create|make|making|draw|paint)\b.*\b(image|photo|picture|art|logo)\b/i.test(lowerMsg) ||
      lowerMsg.includes("គូររូប") ||
      lowerMsg.includes("បង្កើតរូប") ||
      lowerMsg.includes("រូបភាព");

    if (isImageRequest) {
      let prompt = userMessage
        .replace(/^\/(image|imagine)\s*/i, "")
        .replace(/\b(generate|create|make|making|draw|paint)\s+(a|an|me)?\s*(image|photo|picture|art|logo)\s*(of)?\b/gi, "")
        .replace(/បង្កើតរូបភាព|បង្កើតរូប|គូររូបភាព|គូររូប/g, "")
        .trim();

      if (!prompt) {
        prompt = "A beautiful futuristic fantasy landscape";
      }

      // ហៅ Pollinations AI Flux model (ឥតគិតថ្លៃ)
      const seed = Math.floor(Math.random() * 1000000);
      const imageUrl = `https://image.pollinations.ai/p/${encodeURIComponent(prompt)}?width=1024&height=1024&seed=${seed}&nologo=true&enhance=true`;

      return new Response(
        JSON.stringify({
          reply: `នេះជារូបភាពដែលបានបង្កើតតាមការចង់បានរបស់អ្នក៖\n\n![${prompt}](${imageUrl})\n\n*(Prompt: "${prompt}")*`,
          generated_image: imageUrl,
          type: "image",
        }),
        { status: 200, headers }
      );
    }

    // 3. សម្រាប់សំណួរ Chat ធម្មតា (Gemini)
    let geminiBody = rawBody;

    if (Array.isArray(rawBody.messages)) {
      const contents = rawBody.messages.map((msg) => {
        const parts = [];

        if (Array.isArray(msg.parts)) {
          parts.push(...msg.parts);
        } else if (Array.isArray(msg.content)) {
          for (const item of msg.content) {
            if (typeof item === "string") {
              parts.push({ text: item });
            } else if (item.type === "text" && item.text) {
              parts.push({ text: item.text });
            } else if (item.type === "image_url" && item.image_url?.url) {
              const match = item.image_url.url.match(/^data:(.+);base64,(.+)$/);
              if (match) {
                parts.push({
                  inlineData: { mimeType: match[1], data: match[2] },
                });
              }
            }
          }
        } else {
          if (msg.content) parts.push({ text: String(msg.content) });
          else if (msg.text) parts.push({ text: String(msg.text) });
        }

        if (msg.image && typeof msg.image === "string") {
          const match = msg.image.match(/^data:(.+);base64,(.+)$/);
          if (match) {
            parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
          } else {
            parts.push({ inlineData: { mimeType: "image/jpeg", data: msg.image } });
          }
        }

        if (parts.length === 0) {
          parts.push({ text: "" });
        }

        return {
          role: msg.role === "assistant" || msg.role === "model" ? "model" : "user",
          parts,
        };
      });

      geminiBody = {
        contents,
        generationConfig: { maxOutputTokens: 2048 },
      };
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(geminiBody),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return new Response(JSON.stringify(data), { status: response.status, headers });
    }

    const replyText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      "Sorry, I could not generate a response.";

    return new Response(
      JSON.stringify({
        reply: replyText,
        ...data,
      }),
      { status: 200, headers }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers,
    });
  }
};
