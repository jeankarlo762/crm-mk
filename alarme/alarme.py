#!/usr/bin/env python3
"""Despertador: toca um alarme alto às 05:00, 05:30, 06:00 e 06:30, todo dia.

Uso:
    python alarme.py          # fica rodando e toca nos horários
    python alarme.py --teste  # toca o alarme agora, pra testar o volume

Funciona em Windows, Mac e Linux (só precisa de Python 3, sem instalar nada).
Deixe o notebook ligado, na tomada, com a suspensão desativada e o volume alto.
Para parar o alarme que está tocando: Ctrl+C (ou feche a janela).
"""
import datetime
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import wave

HORARIOS = ["05:00", "05:30", "06:00", "06:30"]
DURACAO_SEGUNDOS = 120  # quanto tempo cada alarme toca (2 minutos)
RATE = 44100


def gerar_wav(caminho):
    """Gera um som de despertador: 4 bips rápidos agudos, pausa, repete (~2s)."""
    amostras = []

    def tom(freq, dur, vol=0.95):
        n = int(RATE * dur)
        for i in range(n):
            env = min(1.0, i / 200, (n - i) / 200)  # evita estalo no começo/fim
            onda = math.sin(2 * math.pi * freq * i / RATE)
            onda += 0.5 * math.sin(2 * math.pi * freq * 2 * i / RATE)  # mais "estridente"
            amostras.append(max(-1.0, min(1.0, onda * vol * env * 0.7)))

    def silencio(dur):
        amostras.extend([0.0] * int(RATE * dur))

    for _ in range(2):
        for _ in range(4):
            tom(1800, 0.09)
            silencio(0.07)
        silencio(0.35)

    with wave.open(caminho, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(a * 32767)) for a in amostras))


def tocar_uma_vez(caminho):
    if sys.platform.startswith("win"):
        import winsound
        winsound.PlaySound(caminho, winsound.SND_FILENAME)
        return
    if sys.platform == "darwin":
        cmd = ["afplay", caminho]
    else:
        for prog, args in (("paplay", []), ("aplay", ["-q"]), ("ffplay", ["-nodisp", "-autoexit", "-loglevel", "quiet"])):
            if shutil.which(prog):
                cmd = [prog, *args, caminho]
                break
        else:
            print("\a", end="", flush=True)  # último recurso: beep do terminal
            time.sleep(1)
            return
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def alarme(caminho):
    print(f"\n⏰ ACORDA! ({datetime.datetime.now():%H:%M:%S}) — Ctrl+C pra parar")
    fim = time.time() + DURACAO_SEGUNDOS
    try:
        while time.time() < fim:
            tocar_uma_vez(caminho)
    except KeyboardInterrupt:
        print("Alarme parado.")


def proximo_horario(agora):
    candidatos = []
    for h in HORARIOS:
        hh, mm = map(int, h.split(":"))
        alvo = agora.replace(hour=hh, minute=mm, second=0, microsecond=0)
        if alvo <= agora:
            alvo += datetime.timedelta(days=1)
        candidatos.append(alvo)
    return min(candidatos)


def main():
    pasta = tempfile.mkdtemp()
    caminho = os.path.join(pasta, "alarme.wav")
    gerar_wav(caminho)

    if "--teste" in sys.argv:
        alarme(caminho)
        return

    print("Despertador ligado. Horários:", ", ".join(HORARIOS))
    print("Deixe esta janela aberta e o notebook sem suspender. Ctrl+C pra sair.")
    try:
        while True:
            alvo = proximo_horario(datetime.datetime.now())
            print(f"Próximo alarme: {alvo:%d/%m %H:%M}", end="\r", flush=True)
            while datetime.datetime.now() < alvo:
                time.sleep(1)
            alarme(caminho)
            time.sleep(2)
    except KeyboardInterrupt:
        print("\nDespertador encerrado.")


if __name__ == "__main__":
    main()
