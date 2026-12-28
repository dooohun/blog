// Korean text has few word boundaries, so estimate by characters, not words.
const CHARS_PER_MINUTE = 500;

const readingTime = (content: string) => {
  const prose = content.replace(/```[\s\S]*?```/g, "").replace(/\s+/g, "");
  return `${Math.max(1, Math.ceil(prose.length / CHARS_PER_MINUTE))}분`;
};

export default readingTime;
