"use client";

import Link from "next/link";
import Navbar from "../components/Navbar";
import { authClient } from "../auth/authClient";
import { ArrowRight, Compass, Link2, ScanLine, Sparkles, Waves } from "lucide-react";

const steps = [
  { title: "Choose your anchors", text: "Pick five topics, or let your first associations suggest a starting map.", icon: Compass },
  { title: "Follow the thread", text: "Take turns finding a word connected to the last. See where the trail wanders.", icon: Link2 },
  { title: "Make the connection", text: "An AI referee checks each link. A broken or repeated word costs a life.", icon: ScanLine },
  { title: "See your map grow", text: "Each accepted move can pull the trail toward a different part of your map.", icon: Sparkles },
];

const faqs = [
  ["What makes two words related?", "The referee looks for a clear, direct connection in meaning. Think ocean and wave, or star and galaxy."],
  ["What happens when I lose a life?", "You can keep playing while you have lives left. A broken connection or a repeated word costs one life."],
  ["Can I play with a friend?", "Yes. Create a room and share its code, or join a room with a code from a friend."],
];

export default function AboutPage() {
  const { data: session, isPending } = authClient.useSession();
  const startGoogle = async () => {
    await authClient.signIn.social({
      provider: "google",
      callbackURL: `${window.location.origin}/onboarding`,
      errorCallbackURL: `${window.location.origin}/?error=google`,
    });
  };

  return (
    <div className="km-page">
      <Navbar />
      <main className="km-content km-about-v2">
        <section className="km-about-hero" aria-labelledby="about-title">
          <div className="km-about-hero-copy">
            <p className="km-about-eyebrow"><span /> A little guide to KnowMore</p>
            <h1 id="about-title">One word can lead <em>anywhere.</em></h1>
            <p>Your choices make a trail through ideas. Play a few rounds and discover the shape of the connections you make.</p>
            <a className="km-about-scroll" href="#how-to-play">Let&apos;s see how <ArrowRight size={17} /></a>
          </div>
          <div className="km-about-art" aria-label="Example word trail: ocean, depth, pressure, diamond">
            <div className="km-about-art-top"><span>AN IDEA IN MOTION</span><Waves size={19} /></div>
            <div className="km-about-art-chain" aria-hidden="true"><span className="km-about-art-dot" /><span className="km-about-art-word">ocean</span><span className="km-about-art-word">depth</span><span className="km-about-art-word">pressure</span><span className="km-about-art-word">diamond</span></div>
            <p>Every link takes the thought somewhere new <span>↗</span></p>
          </div>
        </section>

        <section className="km-about-how" id="how-to-play" aria-labelledby="about-how-title">
          <div className="km-about-section-heading"><div><p className="km-kicker">THE BASICS</p><h2 id="about-how-title">A small game. A lot to explore.</h2></div><p>Four simple steps from your first word to your own unique trail.</p></div>
          <ol className="km-about-steps">
            {steps.map(({ title, text, icon: Icon }, index) => <li key={title} className="km-about-step"><div className="km-about-step-top"><span className="km-about-step-icon"><Icon size={21} /></span><span className="km-about-step-number">0{index + 1}</span></div><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </section>

        <section className="km-about-map" aria-labelledby="about-map-title">
          <div className="km-about-map-copy"><p className="km-kicker">A MAP THAT MOVES WITH YOU</p><h2 id="about-map-title">Your words leave a little trail.</h2><p>Your five anchors are places on your map. With each move, we look at where you pulled the conversation from the word before. Over time, those directions form your fingerprint.</p><span>Built from your moves, one link at a time.</span></div>
          <div className="km-about-map-art" aria-hidden="true"><div className="km-about-orbit km-about-orbit-one" /><div className="km-about-orbit km-about-orbit-two" /><span className="km-about-orbit-label km-about-orbit-space">space</span><span className="km-about-orbit-label km-about-orbit-mind">mind</span><span className="km-about-orbit-label km-about-orbit-ocean">ocean</span><span className="km-about-orbit-center"><Sparkles size={23} /></span><span className="km-about-orbit-point km-about-point-one" /><span className="km-about-orbit-point km-about-point-two" /><span className="km-about-orbit-point km-about-point-three" /></div>
        </section>

        <section className="km-about-faq" aria-labelledby="faq-heading"><div className="km-about-faq-heading"><p className="km-kicker">GOOD TO KNOW</p><h2 id="faq-heading">A few questions.</h2><p>The little things you might be wondering before your first game.</p></div><div className="km-about-faq-list">{faqs.map(([question, answer], index) => <article key={question}><span>0{index + 1}</span><div><h3>{question}</h3><p>{answer}</p></div></article>)}</div></section>

        <section className="km-about-cta">
          <div><p className="km-kicker">YOUR NEXT WORD IS WAITING</p>{isPending ? <h2>Ready to play?</h2> : session?.user ? <><h2>Ready for another trail?</h2><p>Pick up where your curiosity takes you.</p></> : <><h2>Ready to start a trail?</h2><p>Make your first connection and see where it leads.</p></>}</div>
          {!isPending && (session?.user ? <Link className="km-button-gold" href="/dashboard">Go to dashboard <ArrowRight size={16} /></Link> : <button className="km-button-gold" onClick={startGoogle}>Continue with Google <ArrowRight size={16} /></button>)}
        </section>
      </main>
    </div>
  );
}
