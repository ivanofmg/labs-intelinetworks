---
title: "Fuerza bruta SSH, de punta a punta: qué saltó y qué se quedó callado"
description: "Apunto una herramienta de fuerza bruta al borde del laboratorio y la sigo hasta el SIEM: la regla que saltó, la que no, y el ataque lento que se cuela entre las dos."
lang: "es"
pubDate: 2026-12-21
draft: true
translationKey: "ssh-brute-force-end-to-end"
series: "Apuntes de laboratorio"
part: 2
tags: ["wazuh", "ssh", "detección", "siem", "fuerza bruta"]
---

En el apunte anterior expliqué por qué todo aquí se reconstruye en un laboratorio aislado. Esta es la primera vez que esa regla rinde: voy a atacar un equipo, ver reaccionar al SIEM y, después, mostrarte el ataque que hace que el SIEM no diga absolutamente nada.

El objetivo es un sustituto del tipo de empresa con la que de verdad trabajo. Llamémosla **Meridian**, un operador logístico ficticio de tres personas con un servidor Linux accesible por SSH porque alguien, hace años, necesitó acceso remoto y nunca lo quitó. Todo lo de abajo corre sobre rangos nuevos `10.20.0.0/24` con cuentas sintéticas. Nada de esto toca una red real.

## El montaje

Cuatro máquinas, todas desechables:

- **edge** — pfSense en el borde.
- **srv01** — Ubuntu 24.04, con OpenSSH expuesto y el agente de Wazuh.
- **siem01** — el manager y el indexador de Wazuh.
- **kali** — el atacante, en su propia VLAN para poder tratarlo como "afuera".

El agente de `srv01` envía `/var/log/auth.log` al manager. Esa es toda la tubería de detección de hoy: log del host, decoder, reglas, alerta.

<figure>
  <img src="/blog/ssh-brute-force/topology.svg" alt="Topología del laboratorio: atacante, pfSense, srv01, y srv01 enviando auth.log al SIEM de Wazuh" />
  <figcaption>El laboratorio — el atacante entra por el borde; el agente manda los logs al SIEM.</figcaption>
</figure>

## El ataque

Desde Kali, un ataque de diccionario sin más contra SSH:

```bash
hydra -l deploy -P rockyou-top1000.txt ssh://10.20.0.20 -t 4
```

Un usuario, mil contraseñas, cuatro hilos. Es la versión ruidosa a propósito: es lo que hace un bot oportunista, y es lo mínimo que cualquier detección debería atrapar.

## Qué deja atrás

En `srv01`, `auth.log` se llena de dos tipos de línea:

```text
Failed password for deploy from 10.20.9.10 port 54122 ssh2
Failed password for invalid user admin from 10.20.9.10 port 54140 ssh2
```

Esa es la materia prima. El SIEM nunca ve "una fuerza bruta": ve un chorro de fallos y tiene que decidir cuándo un chorro se convierte en un incidente.

## Qué saltó

El decoder de sshd de Wazuh etiqueta cada línea, y el ruleset por defecto reacciona en dos etapas:

- Cada fallo individual casa con una **regla de nivel bajo**: `5710` para un usuario inválido, `5716` para una contraseña fallida. Las dos son nivel 5. Por sí solas **no generan alerta**; si lo hicieran, cada error de tecleo en cada servidor te despertaría de noche.
- Cuando los fallos se acumulan, salta la regla agregada **`5720` — "Multiple authentication failures"** en nivel 10. En la regla de fábrica son ocho fallos dentro de dos minutos.

Ese evento de nivel 10 es el que de verdad llega al tablero:

```json
{
  "rule": { "id": "5720", "level": 10,
            "description": "sshd: Multiple authentication failures." },
  "data": { "srcip": "10.20.9.10", "srcuser": "deploy" },
  "agent": { "name": "srv01" }
}
```

<div class="figure-placeholder">
  <span class="ph-tag">Tu captura</span>
  <div class="ph-text">La alerta 5720 en el panel de Wazuh, de tu propia corrida en el lab — captúrala y pégala aquí antes de publicar.</div>
</div>

Ataque ruidoso, detección limpia. Si me quedara aquí, parecería que el SIEM tiene cubierto el SSH. No lo tiene.

## Qué se quedó callado

Reinicio el laboratorio y lanzo el mismo ataque con un solo cambio: lo hago lento.

```bash
hydra -l deploy -P rockyou-top1000.txt ssh://10.20.0.20 -t 1 -W 45
```

Un hilo, 45 segundos de espera entre intentos. Cada fallo sigue cayendo en `auth.log`. Cada fallo sigue casando con la regla `5716`. Pero la regla agregada cuenta fallos **dentro de una ventana** —ocho en dos minutos— y a un intento cada 45 segundos esa ventana nunca se llena. `5720` nunca salta.

El resultado: mil intentos de contraseña, cero alertas. El tablero se queda en verde mientras el ataque corre durante horas. Esta es la parte que mi lado ofensivo vuelve evidente: lo primero que haces contra una regla de frecuencia es ponerte por debajo de su frecuencia. El umbral que frena al bot es un número publicado, y un atacante paciente simplemente se queda debajo.

<figure>
  <img src="/blog/ssh-brute-force/window.svg" alt="Dos líneas de tiempo: el ataque rápido llena la ventana de dos minutos y dispara la regla 5720; el ataque lento se queda por debajo del umbral y no genera alerta" />
  <figcaption>Los mismos mil intentos. La ventana de frecuencia solo ve "demasiados, demasiado rápido".</figcaption>
</figure>

<div class="callout">Una regla de frecuencia responde "¿demasiados, demasiado rápido?". No puede responder "¿demasiados, en total?". Son preguntas distintas, y el ataque lento vive en el hueco entre ambas.</div>

## El arreglo que sobrevive a una reinstalación

No quiero un umbral más listo; quiero una detección que no dependa de la velocidad. Tres cambios, todos escritos donde una reinstalación del laboratorio no los borre (`local_rules.xml` y el `agent.conf` compartido del manager, nunca en el agente):

1. **Una regla de ventana larga.** Una regla propia que cuente fallos de una misma IP de origen durante 30 minutos, no dos. No atrapará el error de tecleo aislado, pero sí 40 fallos de una dirección, por muy espaciados que vengan.
2. **Alertar sobre el éxito tras el fallo.** El evento que nunca debería estar callado es un inicio de sesión *exitoso* desde una IP que venía fallando. Ese es el momento en que la fuerza bruta se volvió brecha, y es independiente del ritmo.
3. **Mirar también el borde.** Envía los logs de pfSense al mismo manager. Un ataque espaciado que se esconde en el ruido del host sigue siendo una sola fuente golpeando un puerto en la frontera.

Y una respuesta activa que bloquee la IP de origen en el firewall en cuanto salte la regla de ventana larga: así el atacante lento recibe el mismo trato que el rápido.

## Qué cambiaría antes de confiar en esto en producción

- **Probar el caso lento a propósito.** Una detección que solo has visto atrapar el ataque ruidoso es una detección que no has probado. Bájale la velocidad hasta que se quede callada, y arregla eso.
- **Poner el éxito-tras-fallo por encima del volumen.** Un inicio de sesión importa más que mil fallos.
- **Ajustar al tráfico real.** En un equipo en producción los fallos de nivel 5 son constantes; la meta no es cero ruido, sino que la *forma* que significa "brecha" siempre escale.

Un atacante paciente apuesta a que tu detección solo sabe contar rápido. Demuéstrale que no, en un laboratorio, antes de que deje de ser un laboratorio.

¿Cuál es la fuerza bruta más lenta que tu detección actual todavía atraparía? ¿Y lo has probado de verdad?
