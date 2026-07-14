export async function onRequest(context) {
  const { request, env } = context;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(request.url);

  try {
    if (url.pathname === '/api/health') {
      return jsonResponse({ 
        status: 'ok', 
        timestamp: new Date().toISOString() 
      }, corsHeaders);
    }

    if (url.pathname === '/api/generate' && request.method === 'POST') {
      const { scriptLine } = await request.json();

      if (!scriptLine || scriptLine.trim() === '') {
        return jsonResponse({ 
          success: false, 
          error: 'Please provide a script line' 
        }, corsHeaders, 400);
      }

      const prompt = await generatePrompt(scriptLine, env);
      const imageUrl = await generateImage(prompt, env);

      return jsonResponse({
        success: true,
        scriptLine,
        prompt,
        imageUrl,
        timestamp: new Date().toISOString()
      }, corsHeaders);
    }

    return jsonResponse({ error: 'Not found' }, corsHeaders, 404);

  } catch (error) {
    console.error('Error:', error);
    return jsonResponse({ 
      success: false, 
      error: error.message 
    }, corsHeaders, 500);
  }
}

async function generatePrompt(script, env) {
  const systemPrompt = `You are an expert at creating image prompts for stick figure illustrations.

Create a detailed visual prompt for this scene: "${script}"

Format your response as:
STYLE: Simple black and white stick figures, minimalist line art, clean lines
SCENE: [Describe the main action clearly]
CHARACTERS: [Stick figure positions and poses]
EMOTION: [How to show feelings with simple stick figure expressions]
BACKGROUND: [Only essential minimal elements]
COMPOSITION: [Camera angle and framing]

Keep it simple and clear for stick figure style.`;

  if (env.GEMINI_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${env.GEMINI_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: systemPrompt }] }],
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 800
            }
          })
        }
      );

      if (res.ok) {
        const data = await res.json();
        return data.candidates[0].content.parts[0].text;
      }
    } catch (e) {
      console.log('Gemini failed, trying Groq...');
    }
  }

  if (env.GROQ_KEY) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${env.GROQ_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'llama3-70b-8192',
          messages: [
            { role: 'system', content: 'You create stick figure image prompts.' },
            { role: 'user', content: systemPrompt }
          ],
          temperature: 0.7,
          max_tokens: 800
        })
      });

      if (res.ok) {
        const data = await res.json();
        return data.choices[0].message.content;
      }
    } catch (e) {
      console.log('Groq failed');
    }
  }

  return `Simple stick figure illustration: ${script}. Black and white, minimalist style, clean lines.`;
}

async function generateImage(prompt, env) {
  try {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt + ' stick figure, black and white, minimalist, simple line art')}?width=1024&height=1024&nologo=true&model=flux&enhance=false`;
    
    const test = await fetch(url, { method: 'HEAD' });
    if (test.ok) {
      console.log('Pollinations success');
      return url;
    }
  } catch (e) {
    console.log('Pollinations failed:', e.message);
  }

  if (env.HF_TOKEN) {
    try {
      const res = await fetch(
        'https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-2-1',
        {
          method: 'POST',
          headers: { 
            'Authorization': `Bearer ${env.HF_TOKEN}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ 
            inputs: prompt + ', stick figure style, simple black and white line drawing, minimalist'
          })
        }
      );

      if (res.ok) {
        const blob = await res.blob();
        const buffer = await blob.arrayBuffer();
        const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
        
        console.log('Hugging Face success (base64)');
        return `data:image/png;base64,${base64}`;
      }
    } catch (e) {
      console.log('HF failed:', e.message);
    }
  }

  console.log('All methods failed, using placeholder');
  return `https://placehold.co/1024x1024/f5f5f5/333333?text=${encodeURIComponent('Stick Figure: ' + prompt.substring(0, 40))}`;
}

function jsonResponse(data, headers, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
    }
