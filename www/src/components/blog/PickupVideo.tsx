import styles from './PickupVideo.module.css';

/** The narrated pickup example in the Hashbrown v0.10.0 announcement. */
export function PickupVideo() {
  const base = '/video/blog/streaming-with-zod';

  return (
    <figure className={styles.demo}>
      <video
        aria-label="Streaming structured output with Zod"
        width={1080}
        height={1080}
        controls
        playsInline
        preload="none"
        poster={`${base}.jpg`}
        src={`${base}.mp4`}
      >
        <track
          kind="captions"
          src={`${base}.vtt`}
          srcLang="en"
          label="English"
        />
      </video>
      <figcaption>
        Streaming structured output with Zod (40 seconds) ·{' '}
        <a href={`${base}.txt`}>Read the transcript</a>
      </figcaption>
    </figure>
  );
}
