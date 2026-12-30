import 'dotenv/config';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

async function run() {
  const interaction = await ai.interactions.create({
    model: 'gemini-3.8-flash-tts',
    input: [
      {
        type: 'text',
        text: 'VoixOff: Rejoins le mouvement dès maintenant ! Pyramide est disponible sur Google via l’URL Pyramide, pyramideblood.com. Téléchargeable et installable sur Android, iPhone, tablette et ordinateur !',
        annotations: [
          {
            type: 'speech_metadata',
            speaker: 'VoixOff',
            style: 'High-impact urban Ivorian French commercial narrator from Abidjan, warm punchy energetic finale, clear crisp articulation on pyramideblood.com',
          },
        ],
      },
      {
        type: 'text',
        text: 'Koffi: C’est sur Pyramide qu’on voit les vrais fans !',
        annotations: [
          {
            type: 'speech_metadata',
            speaker: 'Koffi',
            style: 'Charismatic proud 18-year-old Ivorian teenager from Abidjan shouting the signature catchphrase with joy and authentic Ivorian accent',
          },
        ],
      },
    ] as never,
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: {
        speakers: [
          { speaker: 'VoixOff', voice: 'Charon' },
          { speaker: 'Koffi', voice: 'Puck' },
        ],
      },
    } as never,
    store: false,
  });

  const b64 = interaction.output_audio?.data;
  if (!b64) throw new Error('No audio returned for vo_6.wav');
  const buf = Buffer.from(b64, 'base64');
  fs.writeFileSync('/tmp/pub_locodjro/vo_6.wav', buf);
  console.log(`OK /tmp/pub_locodjro/vo_6.wav (${Math.round(buf.length / 1024)} KB)`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
