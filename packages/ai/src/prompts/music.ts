import { jsonTemplate, object, systemAndUser, text } from "../template.ts";

// The music player (P3-31): a YouTube video's title is often messy ("ARTIST - Song (Official Video) [4K]");
// this turns it into a clean song name and artist. Used only when someone adds a song without typing its name.

export const songTitle = jsonTemplate({
  name: "songTitle",
  temperature: 0,
  messages: ({ title, channel }: { title: string; channel: string }) =>
    systemAndUser(
      `You tidy YouTube music video titles. From the video title and the channel name, give the song's name and its artist, the way a music app shows them. Remove extras like "Official Video", "Lyrics", "4K", "HD", "Audio", "Visualizer", hashtags and emoji. Keep "feat." artists in the artist. The channel is often the artist (drop "VEVO" and " - Topic"). Never invent a song: if it is not music, use the title as the name and the channel as the artist.
Reply ONLY with JSON: {"name": string, "artist": string}.`,
      `Title: ${title}\nChannel: ${channel}`,
    ),
  reply: object({ name: text(), artist: text() }),
  after: (out, input) => ({ name: out.name.trim().slice(0, 200) || input.title, artist: out.artist.trim().slice(0, 200) }),
});
