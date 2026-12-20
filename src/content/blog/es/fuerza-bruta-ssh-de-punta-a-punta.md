---
title: "Fuerza bruta SSH, de punta a punta: qué saltó y qué se quedó callado"
description: "Apunto una herramienta de fuerza bruta al borde del laboratorio y la sigo hasta el SIEM: la regla que saltó, la que no, y el ataque lento que se cuela entre las dos."
lang: "es"
pubDate: 2026-12-21
draft: false
translationKey: "ssh-brute-force-end-to-end"
series: "Apuntes de laboratorio"
part: 2
tags: ["wazuh", "ssh", "detección", "siem", "fuerza bruta"]
---

Antes de entrar en materia, déjame decir para qué es todo esto.

Llevo años trabajando dentro de redes reales —infraestructura, endurecimiento, respuesta— y mi formación es cyber warfare: pensar como el que ataca. Este blog es donde pongo ese conocimiento a trabajar del otro lado, en abierto. La idea no es presumir herramientas: es documentar, paso a paso, cómo un equipo pequeño detecta lo que importa, sin un SOC de veinte personas ni un SIEM carísimo detrás.

Cada entrada es un experimento completo: monto el ataque en un lab aislado, miro qué ve el SIEM, y escribo qué funcionó, qué no, y qué cambiaría antes de confiar en ello en producción. Nada sale de un entorno real; todo se reconstruye con empresa ficticia y datos sintéticos.

¿Hasta dónde quiero llegar? A un playbook reproducible: que cualquiera con dos o tres personas y herramientas abiertas (Wazuh, pfSense, el stack que uso aquí) pueda tomar estas notas y montar detección que aguante a un atacante real, no solo a un bot. Empiezo por lo más común —una fuerza bruta SSH— porque si tu detección no atrapa eso bien, lo demás es decoración.

Dicho esto, vamos al lab.

El objetivo es un sustituto del tipo de empresa con la que trabajo. Llamémosla **Meridian**, un operador logístico de tres personas con un servidor Linux accesible por SSH porque alguien, hace años, necesitó acceso remoto y nunca lo quitó. Corre sobre rangos nuevos `10.20.0.0/24`.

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

El decoder de sshd de Wazuh etiqueta cada línea, y el ruleset por defecto escala en tres pasos:

- Cada fallo individual casa con una **regla de nivel bajo**: `5760`, "sshd: authentication failed", nivel 5. Por sí solo **no genera alerta**; si lo hiciera, cada error de tecleo en cada servidor te despertaría de noche.
- Cuando los fallos se acumulan desde un mismo origen, salta la regla agregada **`5763` — "sshd: brute force trying to get access to the system"** en nivel 10.
- Y como mi lista traía la contraseña correcta, el login terminó entrando. Eso disparó **`40112` — "Multiple authentication failures followed by a success"** en nivel 12. Esta es la que importa: el momento en que la fuerza bruta dejó de ser ruido y se volvió brecha.

Esos eventos escalados son los que de verdad llegan al tablero:

```json
{
  "rule": { "id": "40112", "level": 12,
            "description": "Multiple authentication failures followed by a success." },
  "data": { "srcuser": "deploy" },
  "agent": { "name": "srv01" }
}
```

<figure>
  <img src="/blog/ssh-brute-force/wazuh-alert.jpg" alt="Eventos de Wazuh para srv01: fallos de autenticación 5760 repetidos, la regla 5763 de fuerza bruta en nivel 10, y la regla 40112 — múltiples fallos seguidos de un éxito — en nivel 12" />
  <figcaption>La corrida real en srv01: los fallos (5760) se agregan en la alerta de fuerza bruta (5763), y el login exitoso dispara la 40112 en nivel 12.</figcaption>
</figure>

Ataque ruidoso, detección limpia. Si me quedara aquí, parecería que el SIEM tiene cubierto el SSH. No lo tiene.

## Qué se quedó callado

La versión ruidosa la corrí. La lenta no — no hizo falta, porque el hueco aquí es aritmético, no de suerte.

Cambia una sola opción y el mismo ataque se frena:

```bash
hydra -l deploy -P rockyou-top1000.txt ssh://10.20.0.20 -t 1 -W 45
```

Un hilo, 45 segundos de espera entre intentos. Cada fallo sigue cayendo en el log, y cada uno sigue casando con la regla `5760`. Pero `5763` y `40112` son reglas de frecuencia: saltan con los fallos —y el éxito que viene después— acumulados **dentro de una ventana**. A un intento cada 45 segundos, esa ventana nunca se llena. Los fallos llegan, se registran en nivel 5, y nunca escalan. Mil intentos, ninguna alerta, mientras el atacante tenga paciencia.

Esta es la parte que mi lado ofensivo vuelve evidente: lo primero que haces contra una regla de frecuencia es ponerte por debajo de su frecuencia. El umbral que frena al bot es un número publicado, y un atacante paciente simplemente se queda debajo.

<figure>
  <img src="/blog/ssh-brute-force/window.svg" alt="Dos líneas de tiempo: el ataque rápido llena la ventana y dispara la regla 5763; el ataque lento se queda por debajo del umbral y no genera alerta" />
  <figcaption>Los mismos mil intentos. La ventana de frecuencia solo ve "demasiados, demasiado rápido".</figcaption>
</figure>

<div class="callout">Una regla de frecuencia responde "¿demasiados, demasiado rápido?". No puede responder "¿demasiados, en total?". Son preguntas distintas, y el ataque lento vive en el hueco entre ambas.</div>

## El arreglo que sobrevive a una reinstalación

No quiero un umbral más listo; quiero una detección que no dependa de la velocidad. Tres cambios, todos escritos donde una reinstalación del laboratorio no los borre (`local_rules.xml` y el `agent.conf` compartido del manager, nunca en el agente):

1. **Una regla de ventana larga.** Una regla propia que cuente fallos de una misma IP de origen durante 30 minutos, no dos. No atrapará el error de tecleo aislado, pero sí 40 fallos de una dirección, por muy espaciados que vengan.
2. **Apóyate en la regla de éxito-tras-fallo.** Wazuh ya trae justo esto: `40112`, "múltiples fallos de autenticación seguidos de un éxito", nivel 12. Es la alerta SSH de mayor valor que tienes, así que conéctala a tus notificaciones y amplía su ventana de correlación, porque los fallos de un atacante lento y su éxito final pueden caer fuera del intervalo por defecto.
3. **Mirar también el borde.** Envía los logs de pfSense al mismo manager. Un ataque espaciado que se esconde en el ruido del host sigue siendo una sola fuente golpeando un puerto en la frontera.

Y una respuesta activa que bloquee la IP de origen en el firewall en cuanto salte la regla de ventana larga: así el atacante lento recibe el mismo trato que el rápido.

## Qué cambiaría antes de confiar en esto en producción

- **Probar el caso lento a propósito.** Una detección que solo has visto atrapar el ataque ruidoso es una detección que no has probado. Bájale la velocidad hasta que se quede callada, y arregla eso.
- **Poner el éxito-tras-fallo por encima del volumen.** Un inicio de sesión importa más que mil fallos.
- **Ajustar al tráfico real.** En un equipo en producción los fallos de nivel 5 son constantes; la meta no es cero ruido, sino que la *forma* que significa "brecha" siempre escale.

Un atacante paciente apuesta a que tu detección solo sabe contar rápido. Demuéstrale que no, en un laboratorio, antes de que deje de ser un laboratorio.

¿Cuál es la fuerza bruta más lenta que tu detección actual todavía atraparía? ¿Y lo has probado de verdad?
