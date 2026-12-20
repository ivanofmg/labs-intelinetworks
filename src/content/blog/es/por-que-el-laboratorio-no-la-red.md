---
title: "Por qué el laboratorio, no la red"
description: "Todo lo que publico aquí lo reconstruyo desde cero en un laboratorio aislado. Mi especialidad es la seguridad ofensiva, y justo por eso nada de una red real llega a este blog."
lang: "es"
pubDate: 2026-12-20
draft: false
translationKey: "why-the-lab-not-the-network"
series: "Apuntes de laboratorio"
part: 1
tags: ["purple team", "detección", "laboratorio", "ética"]
---

Casi todos los artículos de seguridad que lees se construyeron dentro de la red real del autor. Los míos no, y es una decisión deliberada que vale la pena explicar antes de que llegue el primer post técnico.

Mi formación es ofensiva: una especialización de maestría en cyber warfare y un trabajo diario que va del endurecimiento de redes e infraestructura a la preparación ante incidentes y las pruebas de tipo red team. Precisamente por eso este blog está hecho al revés. Cuanto mejor entiendes cómo funciona de verdad una intrusión, más evidente resulta que un post público que dibuja una red de producción es un regalo para el siguiente que la sondee.

Así que a este blog le puse una regla, y no se negocia.

## Nada de un entorno real, nunca

Ninguna red de cliente. Ninguna red de empleador. Ni rangos de IP reales, ni nombres de equipos, ni nombres de cuentas, ni capturas con algo real en el encuadre. Dos razones, y se refuerzan entre sí:

- **No es mío para publicarlo.** La arquitectura de una red que me confiaron es de la organización que la posee, haya NDA o no.
- **La defensa informada por el ataque corta por los dos lados.** Si pienso como atacante para defender un sistema, también tengo que pensar en el atacante que está leyendo esto. Un artículo que filtra una topología real, un hueco de detección o la ruta de una herramienta es reconocimiento que entregué gratis.

En cambio, todo lo de aquí se reconstruye en un laboratorio aislado: rangos de direcciones nuevos, una empresa ficticia, datos y usuarios sintéticos, y capturas limpiadas antes de salir a ningún lado. La prueba es simple: **si no lo puedes reproducir desde cero, no se publica.** Esa restricción mejora el texto, no lo empeora. Obliga a bajar cada post hasta el mecanismo, que es la parte que de verdad sirve en tu entorno.

## De qué trata este blog

Ingeniería de detección, vista desde el lado del atacante. El formato se repite:

1. **Ejecuto el ataque en el laboratorio.** Una técnica real contra un objetivo que es mío.
2. **Miro qué deja atrás.** Qué log lo registró, y dónde.
3. **Construyo la detección.** La regla que salta, incluida con honestidad la que no saltó, y por qué.
4. **Hago que sobreviva a una reinstalación.** Configuración que un equipo pequeño pueda mantener de verdad.

El stack es a propósito de equipo pequeño: Proxmox para virtualización, pfSense en el borde, Wazuh como SIEM, Sysmon y Active Directory del lado Windows, Suricata y Zeek para el tráfico, y n8n para los pasos de respuesta. Sin SIEM empresarial, sin un equipo de veinte. Si solo funciona con un presupuesto que la mayoría no tenemos, no es la lección que busco.

## Para quién es

El equipo de dos o tres personas que lleva la seguridad sin un SOC detrás: el que, en EE. UU. o en Latinoamérica, tiene que decidir qué parcha primero un viernes por la tarde y no tiene a quién pasarle el teléfono. Trabajo a ambos lados de esa frontera y en los dos idiomas, así que cada apunte sale en español y en inglés.

<div class="callout">Una nota sobre el lado ofensivo: no lo escondo, y no lo publico. Los ataques viven en el laboratorio para que las defensas se puedan escribir a la luz. Ese es el trato, y es justo el sentido de "purple".</div>

El primer apunte técnico viene a continuación: un intento de fuerza bruta contra el borde del laboratorio, seguido de punta a punta hasta el SIEM: qué saltó, qué se quedó callado y qué cambiaría antes de confiar en ello en producción.
