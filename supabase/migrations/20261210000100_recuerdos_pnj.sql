-- Lo que cada PNJ recuerda de su trato con el grupo (los últimos, los anota el DM con anotar_pnj).
alter table pnj add column recuerdos text[] not null default '{}';
