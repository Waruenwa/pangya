'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ShotAudio } from '@/game/systems/ShotAudio.js';
import { validateNickname, SOCKET_EVENTS, STARTER_PACK } from '@fairway/multiplayer-contracts';
import { getGuestSession, loginGuest, saveNickname, logoutGuest, getInventory, receiveStarterPack } from '@/lib/multiplayer/auth';
import { createMultiplayerSocket } from '@/lib/multiplayer/socket';
import WelcomeStage from './WelcomeStage';
import './WelcomePreview.css';

function Wordmark({ corner = false }) {
  return (
    <div className={`welcome-wordmark${corner ? ' welcome-wordmark--corner' : ''}`} aria-label="Fairway Club">
      {!corner && <div className="welcome-wordmark__emblem" aria-hidden="true"><i /><span /></div>}
      <span className="welcome-wordmark__fairway">Fairway</span>
      <span className="welcome-wordmark__club">Club</span>
    </div>
  );
}

function RewardCards({ inventory }) {
  const character = inventory?.items.find(item => item.itemKey === STARTER_PACK.character.itemKey);
  const clubs = inventory?.items.find(item => item.itemKey === STARTER_PACK.clubSet.itemKey);

  if (!character || !clubs) return null;
  return (
    <div className="starter-rewards" aria-label="Starter pack items">
      <div className="starter-reward">
        <div className="starter-reward__visual">
          <Image src="/assets/characters/roi-portrait.png" width={180} height={180} alt="ROI" unoptimized />
        </div>
        <div className="starter-reward__label"><strong>{character.displayName}</strong><span>Golfer · ×{character.quantity}</span></div>
      </div>
      <div className="starter-reward">
        <div className="starter-reward__visual starter-reward__clubs">
          {['wood', 'iron', 'wedge', 'putter'].map(club => (
            <Image key={club} src={`/assets/clubs/icons/${club}.png`} width={70} height={70} alt={`Lagoon ${club}`} unoptimized />
          ))}
        </div>
        <div className="starter-reward__label"><strong>{clubs.displayName}</strong><span>Club set · ×{clubs.quantity}</span></div>
      </div>
    </div>
  );
}

function SoundIcon({ muted }) {
  return (
    <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" stroke="none" />
      {muted ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>}
    </svg>
  );
}

function ArrowIcon() {
  return <span className="welcome-arrow" aria-hidden="true">⟶</span>;
}

const SOUND_PREFERENCE = 'clover.muted';

function readMutePreference() {
  return localStorage.getItem(SOUND_PREFERENCE) === 'true';
}

function subscribeMutePreference(onChange) {
  window.addEventListener('storage', onChange);
  window.addEventListener('fairway-sound-change', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('fairway-sound-change', onChange);
  };
}

export default function WelcomePreview() {
  const [step, setStep] = useState('login');
  const [player, setPlayer] = useState(null);
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [socketStatus, setSocketStatus] = useState('idle');
  const [inventory, setInventory] = useState(null);
  const [inventoryError, setInventoryError] = useState('');
  const [inventoryAttempt, setInventoryAttempt] = useState(0);
  const muted = useSyncExternalStore(subscribeMutePreference, readMutePreference, () => false);
  const audio = useRef(null);
  const nicknameInput = useRef(null);
  const busyRef = useRef(true);

  useEffect(() => {
    const playerAudio = new ShotAudio();
    playerAudio.setVolume(Number(localStorage.getItem('clover.volume') ?? .75));
    playerAudio.setEnabled(!readMutePreference());
    audio.current = playerAudio;
    return () => { playerAudio.dispose(); audio.current = null; };
  }, []);

  useEffect(() => { audio.current?.setEnabled(!muted); }, [muted]);

  const applyPlayer = useCallback(profile => {
    setPlayer(profile);
    setNickname(profile?.nickname ?? '');
    setInventory(null);
    setInventoryError('');
    setStep(!profile ? 'login' : !profile.nickname ? 'nickname' : profile.onboardingComplete ? 'lobby' : 'starter');
    if (!profile) setSocketStatus('idle');
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getGuestSession(controller.signal).then(profile => {
      if (!controller.signal.aborted) applyPlayer(profile);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) {
        busyRef.current = false;
        setBusy(false);
      }
    });
    return () => controller.abort();
  }, [applyPlayer]);

  const playerId = player?.id;
  useEffect(() => {
    if (!playerId) return;
    const socket = createMultiplayerSocket();
    let cancelled = false;
    let retry;
    let retryDelay = 1000;
    function scheduleRetry() {
      clearTimeout(retry);
      retry = setTimeout(() => { if (!cancelled) socket.connect(); }, retryDelay);
      retryDelay = Math.min(5000, retryDelay * 2);
    }
    async function verifySession() {
      try {
        const active = await getGuestSession();
        if (cancelled) return;
        if (!active) applyPlayer(null);
        else if (active.id !== playerId) applyPlayer(active);
        else scheduleRetry();
      } catch {
        if (!cancelled) scheduleRetry();
      }
    }
    socket.on(SOCKET_EVENTS.welcome, welcome => {
      if (cancelled) return;
      if (welcome.userId !== playerId) {
        socket.disconnect();
        void verifySession();
        return;
      }
      retryDelay = 1000;
      setSocketStatus('authenticated');
    });
    socket.on('connect_error', error => {
      if (cancelled) return;
      setSocketStatus('disconnected');
      if (error.data?.code === 'UNAUTHENTICATED') void verifySession();
      else if (!socket.active) scheduleRetry();
    });
    socket.on('disconnect', reason => {
      if (cancelled) return;
      setSocketStatus('disconnected');
      if (reason === 'io server disconnect') void verifySession();
    });
    socket.connect();
    return () => { cancelled = true; clearTimeout(retry); socket.removeAllListeners(); socket.disconnect(); };
  }, [playerId, applyPlayer]);

  // Both new and partially onboarded accounts resume the server-owned grant.
  // Refreshing after the completion point enters the Lobby directly.
  useEffect(() => {
    if (!playerId || (step !== 'starter' && step !== 'lobby')) return;
    const controller = new AbortController();
    const load = step === 'starter' ? receiveStarterPack : getInventory;
    load(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setPlayer(data.player);
      setInventory(data);
      setInventoryError('');
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) applyPlayer(null);
      else setInventoryError(failure.message || 'Unable to load your inventory. Please try again.');
    });
    return () => controller.abort();
  }, [step, playerId, inventoryAttempt, applyPlayer]);

  function retryInventory() {
    setInventoryError('');
    setInventoryAttempt(attempt => attempt + 1);
  }

  function playCue() {
    audio.current?.play('lock', undefined, .35);
  }

  // Single-flight UI events, backed by server-side bootstrap idempotency.
  async function perform(operation) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (failure) {
      if (failure.status === 401) applyPlayer(null);
      setError(failure.message || 'Something went wrong. Please try again.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function startGuest() {
    playCue();
    void perform(async () => applyPlayer(await loginGuest()));
  }

  function continueGuest(event) {
    event.preventDefault();
    if (busyRef.current) return;
    const validation = validateNickname(nickname);
    if (!validation.ok) {
      setError(validation.message);
      nicknameInput.current?.focus();
      return;
    }
    playCue();
    void perform(async () => applyPlayer(await saveNickname(validation.nickname)));
  }

  function logout() {
    playCue();
    void perform(async () => { await logoutGuest(); applyPlayer(null); });
  }

  function toggleSound() {
    const next = !muted;
    localStorage.setItem(SOUND_PREFERENCE, String(next));
    window.dispatchEvent(new Event('fairway-sound-change'));
    audio.current?.setEnabled(!next);
    if (!next) playCue();
  }

  function showLogin() {
    playCue();
    setStep(player?.nickname ? (player.onboardingComplete ? 'lobby' : 'starter') : 'login');
    setError('');
  }

  return (
    <main className="welcome-shell" data-step={step} data-socket-status={socketStatus}>
      <WelcomeStage />
      {step !== 'login' && <div className="welcome-corner-brand"><Wordmark corner /></div>}
      <div className="welcome-layout">
        {step === 'login' && (
          <section key="login" className="welcome-card welcome-card--login" aria-labelledby="welcome-title">
            <Wordmark />
            <h1 id="welcome-title">Welcome to the fairway</h1>
            <p className="welcome-description">Jump in and play.</p>
            <button className="welcome-primary" type="button" onClick={startGuest} disabled={busy} aria-busy={busy}>Play as Guest <ArrowIcon /></button>
            <p className="welcome-note">No account required.</p>
            {error && <p className="welcome-auth-error" role="alert">{error}</p>}
          </section>
        )}
        {step === 'nickname' && (
          <section key="nickname" className="welcome-card welcome-card--nickname" aria-labelledby="nickname-title">
            <div className="welcome-flag" aria-hidden="true"><i /><span /></div>
            <h1 id="nickname-title">Choose your nickname</h1>
            <form className="welcome-form" onSubmit={continueGuest} noValidate>
              <label htmlFor="guest-nickname" className="welcome-visually-hidden">Nickname</label>
              <input ref={nicknameInput} id="guest-nickname" type="text" value={nickname} placeholder="Golfer01"
                name="nickname" autoComplete="nickname" disabled={busy} onChange={e => { setNickname(e.target.value); if (error) setError(''); }}
                aria-invalid={Boolean(error)} aria-describedby="nickname-help" />
              <p id="nickname-help" className={error ? 'welcome-message welcome-message--error' : 'welcome-message'} aria-live="polite">
                {error || '2–16 characters · letters, numbers, _ or -'}
              </p>
              <button className="welcome-primary welcome-primary--short" type="submit" disabled={busy} aria-busy={busy}>Continue <ArrowIcon /></button>
            </form>
            <button type="button" className="welcome-back" onClick={showLogin} disabled={busy}>‹ Back</button>
          </section>
        )}
        {step === 'starter' && (
          <section key="starter" className="welcome-card welcome-card--starter" aria-labelledby="starter-title">
            <div className="welcome-flag" aria-hidden="true"><i /><span /></div>
            <h1 id="starter-title">Your Starter Pack</h1>
            {inventory?.player.onboardingComplete ? (
              <>
                <RewardCards inventory={inventory} />
                <p className="starter-equipped">Both items are equipped and ready to play.</p>
              </>
            ) : (
              <p className="welcome-description" role="status">
                {inventoryError ? 'Your starter pack is waiting.' : 'Preparing your starter pack…'}
              </p>
            )}
            {inventoryError && <p className="welcome-auth-error" role="alert">{inventoryError}</p>}
            {inventoryError ? (
              <>
                <button type="button" className="welcome-primary welcome-primary--short" onClick={retryInventory}>Try again <ArrowIcon /></button>
                <button type="button" className="welcome-back" disabled={busy} onClick={logout}>Log out</button>
              </>
            ) : (
              <button type="button" className="welcome-primary welcome-primary--short"
                disabled={!inventory?.player.onboardingComplete}
                aria-busy={!inventory?.player.onboardingComplete}
                onClick={() => { playCue(); setStep('lobby'); }}>Continue <ArrowIcon /></button>
            )}
          </section>
        )}
        {step === 'lobby' && (
          <section key="lobby" className="welcome-card welcome-card--profile welcome-card--lobby" aria-labelledby="profile-title">
            <div className="welcome-flag" aria-hidden="true"><i /><span /></div>
            <Image src="/assets/characters/roi-portrait.png" className="welcome-profile-avatar" alt="ROI" width={80} height={80} unoptimized />
            <h1 id="profile-title">Lobby</h1>
            <p className="lobby-player">Welcome, {player?.nickname}!</p>
            {inventory?.player.onboardingComplete && (
              <p className="lobby-equipped" aria-label="Equipped items">
                {inventory.items.find(item => item.characterId === inventory.equipped.characterId && item.kind === 'character_unlock')?.displayName}
                {' · '}
                {inventory.items.find(item => item.itemId === inventory.equipped.clubSetItemId)?.displayName}
                {' equipped'}
              </p>
            )}
            {!inventory && !inventoryError && <p className="lobby-equipped" role="status">Loading your inventory…</p>}
            {inventoryError && <p className="welcome-auth-error" role="alert">{inventoryError} <button type="button" className="welcome-back" onClick={retryInventory}>Try again</button></p>}
            <Link href="/game" className="welcome-primary welcome-primary--short">Practice <ArrowIcon /></Link>
            <div className="welcome-profile-actions">
              <button type="button" className="welcome-back" disabled={busy} onClick={() => { setStep('nickname'); setError(''); }}>‹ Edit nickname</button>
              <button type="button" className="welcome-back" disabled={busy} onClick={logout}>Log out</button>
            </div>
            {error && <p className="welcome-auth-error" role="alert">{error}</p>}
          </section>
        )}
      </div>
      <footer className="welcome-footer">
        <Link href="/game" className="welcome-practice">Single-player practice <span aria-hidden="true">↗</span></Link>
        <button className="welcome-sound" type="button" onClick={toggleSound} aria-label={muted ? 'Turn sound on' : 'Mute sound'} aria-pressed={muted}>
          <SoundIcon muted={muted} />
        </button>
      </footer>
    </main>
  );
}
