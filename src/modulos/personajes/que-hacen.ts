/**
 * Qué hace cada conjuro del catálogo, en una línea y con palabras propias, para que el jugador lo entienda sin
 * el manual. Una línea por conjuro: "Nombre: qué hace". Los números son los del nivel más bajo en que se lanza.
 */
const TEXTO = `
Amigos: por un minuto le caés muy bien a alguien; después sabe que lo manipulaste
Burla cruel: un insulto mágico que hace 1d4 psíquico y le da desventaja en su próximo ataque (se salva con Sabiduría)
Contacto electrizante: tocás y hacés 1d8 de relámpago; además no puede reaccionar hasta su turno
Cuchilla protectora: hasta tu próximo turno resistís el daño de las armas
Estallido arcano: un rayo de energía que hace 1d10 de fuerza; más rayos al subir de nivel
Flamear: una llama en tu mano que alumbra, o que tirás para hacer 1d8 de fuego
Garrote: tu garrote o bastón pega con tu Sabiduría y hace 1d8
Ilusión menor: creás un sonido o una imagen quieta y chica que engaña
Impacto verdadero: tu próximo ataque contra ese enemigo va con ventaja
Látigo de espinas: 1d6 perforante y lo arrastrás 10 pies hacia vos
Llama sagrada: baja fuego divino que hace 1d8 radiante (se salva con Destreza; la cobertura no lo ayuda)
Luces danzantes: hasta cuatro lucecitas que movés para alumbrar
Luz: un objeto que tocás alumbra como una antorcha durante una hora
Magia druídica: efectos chiquitos de la naturaleza, como abrir una flor o saber el clima
Mano de mago: una mano fantasma que mueve cosas livianas a distancia
Mensaje: le susurrás a alguien lejos y solo él te oye y te contesta
Orientación divina: un aliado suma 1d4 a una prueba
Perdonar la vida: un caído a 0 PV queda estable
Prestidigitación: trucos menores, como limpiar, ensuciar, prender una vela o dar sabor
Rayo de escarcha: 1d8 de frío y se mueve 10 pies menos
Remendar: arregla una rotura en un objeto
Resistencia: un aliado suma 1d4 a una tirada de salvación
Rociada de veneno: una nube que hace 1d12 de veneno a alguien muy cerca (se salva con Constitución)
Saeta de fuego: un proyectil que hace 1d10 de fuego
Salpicadura de ácido: 1d6 de ácido a uno o dos que estén juntos (se salvan con Destreza)
Taumaturgia: señales de poder divino, como voz atronadora o temblores que no dañan
Toque gélido: 1d8 necrótico a distancia y no se puede curar hasta tu próximo turno
Alarma: te avisa si alguien entra en un lugar que protegiste
Amistad con los animales: una bestia deja de verte como amenaza (se salva con Sabiduría)
Armadura de Agathys: ganás 5 PV temporales y quien te pega de cerca recibe 5 de frío
Armadura de mago: sin armadura, tu CA pasa a ser 13 más tu Destreza
Bendecir: tres aliados suman 1d4 a sus ataques y salvaciones
Brazos de Hadar: tentáculos a tu alrededor que hacen 2d6 necrótico (Fuerza: la mitad)
Buenas bayas: diez bayas que curan 1 PV cada una y alimentan por un día
Caída de pluma: hasta cinco que caen bajan despacio y no se lastiman
Comprensión idiomática: entendés cualquier idioma hablado o escrito
Crear o destruir agua: llenás un recipiente, hacés llover o quitás niebla
Curar heridas: tocás a alguien y recupera 1d8 más tu característica mágica
Detectar el bien y el mal: sentís si hay celestiales, infernales, muertos vivientes y parecidos cerca
Detectar magia: sentís la magia que hay a 30 pies
Detectar venenos y enfermedades: sentís los venenos y las enfermedades cercanas
Disco flotante de Tenser: una plataforma que te sigue y carga hasta 500 libras
Disfrazarse: cambiás cómo te ves, ropa incluida, con una ilusión
Dormir: duerme criaturas hasta sumar 5d8 PV, empezando por las más débiles
Duelo obligado: un enemigo queda obligado a pelear con vos (se salva con Sabiduría)
Encontrar familiar: aparece un espíritu con forma de animal que te ayuda y explora
Enmarañar: plantas que atrapan a los que estén en la zona (se salvan con Fuerza)
Escritura ilusoria: un mensaje que solo pueden leer los que elegís
Escudo: con tu reacción, +5 a la CA hasta tu próximo turno
Escudo de la fe: +2 a la CA de alguien
Favor divino: tus armas suman 1d4 radiante
Fuego feérico: marca con luz a los enemigos y los atacan con ventaja (se salvan con Destreza)
Golpe abrasador: tu próximo golpe suma 1d6 de fuego y lo deja ardiendo
Golpe estruendoso: tu próximo golpe suma 2d6 de trueno y lo empuja 10 pies
Golpe iracundo: tu próximo golpe suma 1d6 psíquico y puede asustarlo
Grasa: el piso queda resbaloso y el que lo pisa se puede caer
Hablar con los animales: entendés y hablás con las bestias
Hechizar persona: un humanoide te trata como amigo (se salva con Sabiduría)
Heroísmo: no puede asustarse y gana PV temporales en cada turno
Identificar: sabés qué hace un objeto mágico y cómo se usa
Imagen silenciosa: una ilusión visual sin sonido que podés mover
Impacto enmarañador: tu próximo golpe lo atrapa con enredaderas que le hacen 1d6 por turno
Infligir heridas: tocás y hacés 3d10 necrótico
Mal de ojo: maldecís a uno; tus ataques le suman 1d6 necrótico y falla más en una característica
Manos ardientes: un abanico de llamas que hace 3d6 de fuego (Destreza: la mitad)
Marca del cazador: marcás una presa; tus golpes de arma le suman 1d6 y la rastreás mejor
Nube brumosa: una niebla espesa que no deja ver
Onda atronadora: 2d8 de trueno a los que están pegados a vos y los empuja (Constitución: la mitad)
Orbe cromático: una esfera que hace 3d8 del elemento que elijas
Orden imperiosa: una palabra que lo obliga a obedecer en su turno, como «huí» o «soltá» (se salva con Sabiduría)
Palabra sanadora: como acción adicional y a distancia, cura 1d4 más tu característica mágica
Perdición: tres enemigos restan 1d4 a sus ataques y salvaciones (se salvan con Carisma)
Protección contra el bien y el mal: infernales, muertos vivientes y parecidos lo atacan con desventaja
Proyectil mágico: tres dardos que nunca fallan y hacen 1d4+1 de fuerza cada uno
Purificar comida y bebida: les saca el veneno y las enfermedades a la comida y el agua
Ráfaga de espinas: tu próximo disparo explota en espinas que hacen 1d10 alrededor (Destreza: la mitad)
Rayo de dolencia: 2d8 de veneno y puede dejarlo envenenado
Rayo guiado: 4d6 radiante y el próximo ataque contra él va con ventaja
Reprensión infernal: con tu reacción, al que te lastimó le hacés 2d10 de fuego (Destreza: la mitad)
Retirada expeditiva: corrés como acción adicional en cada turno
Rociada de color: luces que ciegan hasta sumar 6d10 PV de criaturas
Salto: alguien salta el triple de lejos
Santuario: quien quiera atacar al protegido tiene que pasar Sabiduría o elegir a otro
Sirviente invisible: una fuerza invisible que hace tareas simples
Susurros disonantes: 3d6 psíquico y lo hace huir (Sabiduría: la mitad y no huye)
Terribles carcajadas de Tasha: se tira al piso de la risa y no puede hacer nada (se salva con Sabiduría)
Vida falsa: ganás 1d4+4 PV temporales
Virote encantado: 1d12 de relámpago, y podés seguir haciéndole 1d12 cada turno
Zancada prodigiosa: alguien se mueve 10 pies más por turno
Agrandar/Reducir: agranda o achica algo o a alguien, y cambia lo fuerte que pega
Alterar el propio aspecto: cambiás tu cuerpo: apariencia, garras o branquias
Animal mensajero: un animalito lleva tu mensaje a un lugar
Apertura: abre una cerradura con un golpe que se oye lejos
Arma espiritual: un arma flotante que pega como acción adicional: 1d8 de fuerza más tu característica mágica
Arma mágica: un arma común pasa a tener +1 al ataque y al daño
Augurio: preguntás si algo que vas a hacer saldrá bien o mal
Aumentar característica: ventaja en las pruebas de una característica
Aura mágica de Nystul: hace que algo parezca mágico, o que deje de parecerlo
Auxilio divino: tres aliados suben 5 PV su máximo y su vida actual
Boca mágica: un objeto dice un mensaje cuando pasa lo que elegiste
Brote de espinas: el suelo se llena de púas que hacen 2d4 cada 5 pies que se camina
Calentar metal: el metal arde y le hace 2d8 de fuego por turno a quien lo toca
Calmar emociones: apaga el miedo o la furia de un grupo (se salvan con Carisma)
Cautivar: los que te escuchan no prestan atención a otra cosa (se salvan con Sabiduría)
Ceguera/Sordera: deja ciego o sordo a uno (se salva con Constitución)
Cerradura arcana: cierra con magia una puerta o un cofre
Contorno borroso: te atacan con desventaja
Cordón de flechas: flechas clavadas que atacan solas al que se acerca: 1d6 cada una
Corona de locura: un humanoide ataca a quien vos elijas (se salva con Sabiduría)
Descanso apacible: un muerto no se pudre ni se levanta como muerto viviente
Detectar pensamientos: leés lo que piensan cerca tuyo
Encontrar corcel: aparece un espíritu con forma de montura fiel
Encontrar trampas: sentís si hay trampas a la vista
Esfera flamígera: una bola de fuego que movés y hace 2d6 (Destreza: la mitad)
Estallar: un ruido que hace 3d8 de trueno en una zona (Constitución: la mitad)
Filo flamígero: una hoja de fuego en tu mano que hace 3d6
Flecha ácida de Melf: 4d4 de ácido al pegar y 2d4 más al final de su turno
Fuerza fantasmal: alguien cree en una ilusión que puede hacerle 1d6 psíquico por turno (se salva con Inteligencia)
Golpe marcador: tu próximo golpe suma 2d6 radiante y lo deja brillando, sin poder esconderse
Imagen múltiple: tres copias tuyas que confunden a los que te atacan
Inmovilizar persona: un humanoide queda paralizado (se salva con Sabiduría)
Invisibilidad: alguien se vuelve invisible hasta que ataque o lance un conjuro
Levitar: algo o alguien sube y queda flotando
Llama continua: una llama que alumbra para siempre y no quema
Localizar animales o plantas: sabés dónde está el más cercano de una especie
Localizar objeto: sentís hacia dónde está un objeto que conocés
Nube de dagas: dagas que giran en un cubo y hacen 4d4 a quien entre
Oración de curación: en diez minutos, hasta seis recuperan 2d8 más tu característica mágica
Oscuridad: una esfera negra que ni la visión en la oscuridad atraviesa
Pasar sin dejar rastro: +10 en Sigilo para todo el grupo
Paso brumoso: te teletransportás 30 pies como acción adicional
Piel robliza: la CA de alguien no baja de 16
Protección contra el veneno: corta un veneno y da resistencia
Ráfaga de viento: un viento en línea que empuja 15 pies (se salvan con Fuerza)
Rayo abrasador: tres rayos de 2d6 de fuego, al mismo o a varios
Rayo de debilitamiento: el golpeado hace la mitad de daño con armas de Fuerza
Rayo de luna: una columna de luz que hace 2d10 radiante (Constitución: la mitad)
Restablecimiento menor: cura una enfermedad, ceguera, sordera, parálisis o veneno
Sentido animal: ves y oís por los sentidos de una bestia amiga
Silencio: una zona sin sonido, donde no se lanzan conjuros con palabras
Sugestión: convencés a alguien de hacer algo razonable (se salva con Sabiduría)
Telaraña: llena un lugar de telas que atrapan (se salvan con Destreza)
Trepar cual arácnido: alguien camina por paredes y techos
Truco de la cuerda: una cuerda lleva a un escondite invisible por una hora
Ver lo invisible: ves lo que está invisible
Vínculo protector: un aliado gana +1 a la CA y a las salvaciones y resiste el daño, y vos recibís lo mismo
Visión en la oscuridad: alguien ve a oscuras hasta 60 pies
Zona de verdad: los que están ahí no pueden mentir (se salvan con Carisma)
Acelerar: el doble de velocidad, +2 a la CA y una acción más; al terminar, un turno agotado
Arma elemental: un arma gana +1 y suma 1d4 de un elemento
Aura de vitalidad: cada turno, como acción adicional, curás 2d6 a alguien cerca
Bola de fuego: una explosión de 20 pies que hace 8d6 de fuego (Destreza: la mitad). ¡Ojo con los aliados!
Caminar sobre las aguas: hasta diez caminan sobre agua, barro o lava
Círculo mágico: un círculo que infernales, muertos vivientes y parecidos no cruzan
Clarividencia: ves u oís un lugar lejano que conocés
Cobijo seguro de Leomund: una cúpula para descansar a salvo ocho horas
Conjurar animales: aparecen espíritus con forma de bestia que pelean por vos
Conjurar bombardeo: un cono de armas o flechas que hace 3d8 (Destreza: la mitad)
Contraconjuro: con tu reacción, cortás el conjuro que alguien está lanzando
Corcel fantasmal: un caballo ilusorio muy rápido por una hora
Crear comida y agua: comida y agua para quince personas
Crecimiento vegetal: las plantas crecen y frenan el paso, o mejoran la cosecha
Disipar magia: termina los conjuros sobre algo o alguien
Don de lenguas: alguien entiende y habla todos los idiomas
Espíritus guardianes: espíritus a tu alrededor hacen 3d8 a los enemigos y los frenan (Sabiduría: la mitad)
Faro de esperanza: tus aliados curan siempre el máximo y resisten mejor en Sabiduría
Fingir muerte: alguien parece muerto y resiste casi todo el daño
Flecha relampagueante: tu próximo disparo hace 4d8 de relámpago y 2d8 alrededor
Forma gaseosa: alguien se vuelve nube y pasa por rendijas
Fundirse con la piedra: te metés dentro de una roca
Glifo custodio: una runa trampa que explota (5d8) o suelta un conjuro
Golpe cegador: tu próximo golpe suma 3d8 radiante y puede dejarlo ciego
Hablar con las plantas: las plantas te cuentan qué pasó y te hacen lugar
Hablar con los muertos: un cadáver contesta cinco preguntas
Hambre de Hadar: una esfera negra y helada: 2d6 de frío al empezar y 2d6 de ácido al terminar el turno
Imagen mayor: una ilusión con sonido, olor y temperatura
Indetectabilidad: nadie te encuentra con magia de adivinación
Intermitencia: al final de tu turno podés desaparecer hasta el siguiente
Lanzar maldición: una maldición: desventaja, turnos perdidos o más daño (se salva con Sabiduría)
Llamar al relámpago: una nube suelta un rayo por turno: 3d10 (Destreza: la mitad)
Luz del día: una esfera de luz enorme
Manto del cruzado: los aliados cercanos suman 1d4 radiante a sus golpes de arma
Miedo: un cono que hace soltar todo y huir (se salvan con Sabiduría)
Muro de viento: una pared de viento que hace 3d8 y desvía flechas
Nube apestosa: un gas que hace perder el turno (se salvan con Constitución)
Palabra sanadora de masas: hasta seis recuperan 1d4 más tu característica mágica, como acción adicional
Pauta hipnótica: colores que dejan a los que miran sin poder actuar (se salvan con Sabiduría)
Protección contra la energía: resistencia a un elemento
Quitar maldición: termina las maldiciones sobre alguien u objeto
Ralentizar: hasta seis van a la mitad, con menos CA y menos acciones (se salvan con Sabiduría)
Rayo relampagueante: una línea de 100 pies que hace 8d6 de relámpago (Destreza: la mitad)
Reanimar a los muertos: un cadáver se levanta como esqueleto o zombi a tus órdenes
Recado: un mensaje de 25 palabras a alguien, esté donde esté
Respiración acuática: hasta diez respiran bajo el agua por un día
Revivir: devuelve a la vida con 1 PV a quien murió hace menos de un minuto
Toque vampírico: 3d6 necrótico, y te curás la mitad
Tormenta de granizo: aguanieve que tapa la vista, tira al piso y corta la concentración
Volar: alguien vuela a 60 pies por turno
Adivinación: tu dios contesta una pregunta sobre los próximos siete días
Asesino fantasmal: su peor pesadilla lo asusta y le hace 4d10 psíquico por turno (se salva con Sabiduría)
Aura de pureza: los aliados cercanos resisten venenos, enfermedades y condiciones
Aura de vida: los aliados cercanos resisten el daño necrótico y los caídos recuperan 1 PV
Cofre secreto de Leomund: un cofre escondido en otro plano que llamás cuando querés
Compulsión: hacés que varios caminen para donde digas (se salvan con Sabiduría)
Confusión: un grupo actúa al azar (se salvan con Sabiduría)
Conjurar elementales menores: aparecen elementales chicos que te obedecen
Conjurar seres de los bosques: aparecen criaturas feéricas que te obedecen
Controlar el agua: movés, abrís o desbordás el agua de un lugar
Custodia contra la muerte: la primera vez que caería a 0 PV, queda con 1
Destierro: mandás a alguien a otro plano (se salva con Carisma)
Dominar bestia: controlás a una bestia (se salva con Sabiduría)
Elaborar: convertís materiales en cosas hechas
Escudo de fuego: llamas que te dan resistencia y hacen 2d8 a quien te pega de cerca
Esfera elástica de Otiluke: encierra a alguien en una esfera que nada atraviesa (se salva con Destreza)
Golpe asombroso: tu próximo golpe suma 4d6 psíquico y lo deja torpe
Guardián de la fe: un guardián espectral que hace 20 radiante al que se acerca (Destreza: la mitad)
Hiedras atrapadoras: una enredadera que arrastra a uno 20 pies por turno (se salva con Destreza)
Insecto gigante: convierte bichos en gigantes que te obedecen
Invisibilidad mayor: invisible aunque ataque o lance conjuros
Libertad de movimiento: nada lo frena, lo atrapa ni lo paraliza
Localizar criatura: sentís hacia dónde está alguien que conocés
Marchitar: 8d8 necrótico a uno (Constitución: la mitad)
Mastín fiel de Mordenkainen: un perro guardián invisible que avisa y muerde (4d8)
Muro de fuego: una pared de llamas que hace 5d8 (Destreza: la mitad)
Ojo arcano: un ojo invisible que mandás a explorar
Piel pétrea: resistís el daño de armas no mágicas
Polimorfar: convierte a alguien en una bestia (si no quiere, se salva con Sabiduría)
Puerta dimensional: te teletransportás hasta 500 pies, con uno más
Sanctasanctórum privado de Mordenkainen: un lugar a salvo de espías y teletransportes
Tentáculos negros de Evard: tentáculos que atrapan y hacen 3d6 por turno (se salvan con Destreza)
Terreno alucinatorio: un paisaje parece otro
Tormenta de hielo: granizo que hace 2d8 contundente y 4d6 de frío (Destreza: la mitad)
Transformar piedra: moldeás la piedra como arcilla
Animar los objetos: hasta diez objetos cobran vida y pelean por vos
Caparazón antivida: una barrera que los seres vivos no cruzan
Carcaj rápido: dos disparos más por turno, como acción adicional
Castigo desterrador: tu próximo golpe suma 5d10 de fuerza y puede mandarlo a otro plano
Círculo de poder: los aliados cercanos resisten mejor la magia
Círculo de teletransporte: un portal a un círculo que conocés
Comunión: tu dios contesta tres preguntas por sí o por no
Comunión con la naturaleza: conocés el terreno, la gente y las criaturas de la zona
Conjurar descarga: una lluvia de proyectiles que hace 8d8 en una zona (Destreza: la mitad)
Conjurar elemental: aparece un elemental que te obedece mientras te concentres
Cono de frío: un cono de 60 pies que hace 8d8 de frío (Constitución: la mitad)
Conocimiento de leyendas: averiguás la historia de alguien, un lugar o un objeto famoso
Contactar con otro plano: una entidad contesta cinco preguntas; puede dañarte la mente
Contagio: tu toque contagia una enfermedad mágica
Creación: creás un objeto con materia de sombras por un tiempo
Curar heridas en masa: hasta seis recuperan 3d8 más tu característica mágica
Descarga flamígera: una columna que hace 4d6 de fuego y 4d6 radiante (Destreza: la mitad)
Disipar el bien y el mal: te protege de infernales y parecidos, y los puede echar a su plano
Doble engañoso: te volvés invisible y aparece un doble que manejás
Dominar persona: controlás a un humanoide (se salva con Sabiduría)
Dotar de consciencia: una bestia o planta pasa a pensar y hablar
Escudriñamiento: ves y oís a alguien esté donde esté (se salva con Sabiduría)
Geas: una orden que, si no la cumple, le hace 5d10 psíquico (se salva con Sabiduría)
Inmovilizar monstruo: paraliza a cualquier criatura viva (se salva con Sabiduría)
La mano de Bigby: una mano gigante que pega 4d8, empuja, agarra o te cubre
Ligadura de los planos: un ser de otro plano queda a tu servicio (se salva con Carisma)
Ligadura telepática de Rary: hasta ocho hablan con la mente por una hora
Mensaje onírico: entrás en el sueño de alguien para hablarle o asustarlo
Modificar recuerdo: cambiás lo que alguien recuerda (se salva con Sabiduría)
Muro de fuerza: una pared invisible que nada atraviesa
Muro de piedra: levantás una pared de piedra
Nube aniquiladora: una niebla que avanza y hace 5d8 de veneno (Constitución: la mitad)
Onda destructiva: 5d6 de trueno y 5d6 radiante o necrótico a tu alrededor, y los tira al piso (Constitución: la mitad)
Pasamiento: abre un pasillo en una pared
Plaga de insectos: langostas que hacen 4d10 (Constitución: la mitad)
Reencarnar: un muerto vuelve en un cuerpo nuevo, quizás de otra raza
Restablecimiento mayor: quita agotamiento, petrificación, maldiciones o pérdida de características
Revivir a los muertos: devuelve la vida a quien murió hace menos de diez días
Sacralizar: consagra o maldice un lugar
Similitud: cambiás cómo se ve todo tu grupo
Telequinesia: movés cosas y criaturas con la mente
Zancada arbórea: entrás en un árbol y salís por otro
Aliado de los planos: pedís ayuda a un ser de otro plano, que pone su precio
Baile irresistible de Otto: lo obligás a bailar sin parar
Barrera de cuchillas: una pared de hojas que hace 6d10 (Destreza: la mitad)
Cadena de relámpagos: un rayo que salta a cuatro objetivos: 10d8 (Destreza: la mitad)
Caminar con el viento: el grupo se vuelve nube y viaja rapidísimo
Círculo de muerte: 8d6 necrótico en una zona enorme (Constitución: la mitad)
Conjurar ser feérico: aparece un feérico poderoso que te obedece
Contingencia: dejás listo un conjuro que salta solo cuando pasa algo
Crear muerto viviente: levantás necrófagos a tus órdenes
Dañar: 14d6 necrótico a uno, sin matarlo (Constitución: la mitad)
De la carne a la piedra: lo convierte de a poco en estatua (se salva con Constitución)
Desintegrar: un rayo que hace 10d6+40 de fuerza y hace polvo al que cae (se salva con Destreza)
Encontrar la senda: sabés el camino más corto a un lugar
Esfera congelante de Otiluke: una explosión helada de 10d6 (Constitución: la mitad)
Festín de los héroes: un banquete que cura, sube los PV y quita el miedo
Frasco mágico: tu alma entra en un recipiente y puede poseer cuerpos
Globo de invulnerabilidad: los conjuros de nivel 5 o menos no te alcanzan
Guardas y custodias: protege un edificio con niebla, puertas cerradas y trampas
Ilusión programada: una ilusión que arranca sola cuando pasa algo
Interdicción: nadie se teletransporta a esa zona, y daña a los seres que elijas
Invocación instantánea de Drawmij: un objeto marcado aparece en tu mano
Mirada penetrante: con la mirada dormís, asustás o enfermás a uno por turno (se salva con Sabiduría)
Muro de espinas: una pared de zarzas que hace 7d8 (Destreza: la mitad)
Muro de hielo: una pared de hielo que hace 10d6 al aparecer (Destreza: la mitad)
Palabra de regreso: vos y cinco más vuelven al instante a un santuario
Portal arcano: dos portales unidos, hasta 500 pies
Rayo solar: una línea de luz que hace 6d8 radiante y ciega (Constitución: la mitad)
Remover tierra: cambiás la forma del terreno
Sanar: cura 70 PV y quita ceguera, sordera y enfermedades
Sugestión de masas: convencés a doce de hacer algo razonable (se salvan con Sabiduría)
Viajar mediante plantas: entrás por una planta y salís por otra, a cualquier distancia
Visión verdadera: ves en la oscuridad, lo invisible y a través de las ilusiones
Bola de fuego de explosión retardada: una bola que crece mientras esperás: 12d6 o más de fuego (Destreza: la mitad)
Conjurar celestial: aparece un celestial que te ayuda
Dedo de la muerte: 7d8+30 necrótico; si muere, se levanta como zombi (Constitución: la mitad)
Desplazamiento de plano: viajás a otro plano con el grupo, o mandás ahí a un enemigo
Espada de Mordenkainen: una espada de energía que hace 3d10 por turno
Espejismo arcano: un terreno se ve, se oye y se siente como otro
Etereidad: entrás al plano etéreo y cruzás paredes
Invertir gravedad: en esa zona todos caen hacia arriba
Jaula de fuerza: una prisión invisible de la que casi nadie sale
Magnifica mansión de Mordenkainen: una mansión mágica con comida y sirvientes por un día
Palabra divina: castiga según los PV: ensordece, ciega, aturde o mata (se salvan con Carisma)
Proyectar imagen: una copia tuya en un lugar que conocés
Recluir: esconde algo o a alguien, dormido y oculto a la magia
Regenerar: cura 4d8+15, después 1 PV por turno, y hace crecer lo perdido
Resurrección: devuelve la vida a quien murió hace menos de un siglo
Rociada prismática: rayos de colores con efectos al azar, muchos de 10d6 (Destreza)
Símbolo: una runa trampa terrible: muerte, dolor, miedo o sueño
Simulacro: una copia de alguien hecha de nieve, con la mitad de sus PV
Teleportar: el grupo viaja al instante a un lugar, con algo de riesgo
Tormenta de fuego: llamas donde quieras que hacen 7d10 (Destreza: la mitad)
Antipatía/Simpatía: algo atrae o espanta a un tipo de criatura
Aura sagrada: tus aliados se salvan con ventaja y los atacan con desventaja
Campo antimagia: a tu alrededor no funciona la magia
Clonar: un cuerpo de repuesto por si morís
Controlar el clima: cambiás el clima de la zona
Debilidad mental: 4d6 psíquico y le deja la mente en blanco (se salva con Inteligencia)
Dominar monstruo: controlás a cualquier criatura (se salva con Sabiduría)
Explosión solar: una luz que hace 12d6 radiante y ciega (Constitución: la mitad)
Formas de animal: convertís a tus aliados en bestias
Laberinto: mandás a uno a un laberinto en otro plano hasta que encuentre la salida
Labia: tus pruebas de Carisma no bajan de 15 y ninguna magia nota tus mentiras
Mente en blanco: nadie le lee la mente ni le hace daño psíquico
Nube incendiaria: una nube ardiente que hace 10d8 (Destreza: la mitad)
Palabra de poder aturdir: aturde a uno con 150 PV o menos
Semiplano: una puerta a una habitación escondida
Telepatía: hablás con la mente con alguien, esté donde esté
Terremoto: el suelo tiembla, se abre y derrumba edificios
Tsunami: una ola gigante que hace 6d10 (Fuerza: la mitad)
Cambiar de forma: te convertís en otras criaturas poderosas
Cautiverio: encierra a alguien para siempre (se salva con Sabiduría)
Deseo: la magia más poderosa: copia cualquier conjuro de nivel 8 o menos, o pide algo más, con riesgo
Detener el tiempo: jugás de 2 a 5 turnos seguidos mientras todo está quieto
Muro prismático: una pared de siete colores, cada uno con su castigo
Némesis inexorable: su peor miedo ataca a un grupo entero: 4d10 psíquico por turno (se salvan con Sabiduría)
Palabra de poder matar: muere al instante uno con 100 PV o menos
Palabra de poder sanar: alguien recupera todos sus PV y se sacude los males
Polimorfismo verdadero: convierte criaturas u objetos en otros, quizás para siempre
Presciencia: ventaja en todo y lo atacan con desventaja, por ocho horas
Proyección astral: el grupo viaja al plano astral dejando el cuerpo atrás
Resurrección verdadera: devuelve la vida a quien murió hace menos de dos siglos, aunque no haya cuerpo
Sanar a las masas: repartís 700 PV de curación
Tormenta de venganza: una tormenta que empeora turno a turno: truenos, ácido, rayos y hielo
Tromba de meteoritos: cuatro meteoritos que hacen 20d6 de fuego y 20d6 contundente (Destreza: la mitad)
Umbral: un portal a otro plano, que puede traer a alguien por su nombre
`;

export const QUE_HACE = new Map(
  TEXTO.trim()
    .split("\n")
    .map((l) => {
      const corte = l.indexOf(": ");
      return [l.slice(0, corte), l.slice(corte + 2)] as const;
    }),
);
