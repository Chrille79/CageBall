import { describe, expect, it } from 'vitest';
import { Team } from '../Team';
import { TeamLobby } from './TeamLobby';

describe('TeamLobby', () => {
  it('puts a new person in the middle', () => {
    const lobby = new TeamLobby(4, 3);
    expect(lobby.join('pad:0')).toBe(true);
    expect(lobby.seats).toEqual([{ device: 'pad:0', team: undefined }]);
  });

  it('lets a person in only once', () => {
    const lobby = new TeamLobby(4, 3);
    lobby.join('keyboard');
    expect(lobby.join('keyboard')).toBe(false);
    expect(lobby.seats.length).toBe(1);
  });

  it('is full at the highest number of people', () => {
    const lobby = new TeamLobby(2, 3);
    lobby.join('a');
    lobby.join('b');
    expect(lobby.join('c')).toBe(false);
  });

  it('moves left to the home team and right to the away team', () => {
    const lobby = new TeamLobby(4, 3);
    lobby.join('a');
    lobby.join('b');
    lobby.move('a', -1);
    lobby.move('b', 1);
    expect(lobby.seats).toEqual([
      { device: 'a', team: Team.Home },
      { device: 'b', team: Team.Away },
    ]);
  });

  it('steps back to the middle before changing team', () => {
    const lobby = new TeamLobby(4, 3);
    lobby.join('a');
    lobby.move('a', -1);
    lobby.move('a', 1);
    expect(lobby.seats[0]?.team).toBeUndefined();
    lobby.move('a', 1);
    expect(lobby.seats[0]?.team).toBe(Team.Away);
    lobby.move('a', 1);
    expect(lobby.seats[0]?.team).toBe(Team.Away);
  });

  it('lets nobody into a full team', () => {
    const lobby = new TeamLobby(4, 1);
    lobby.join('a');
    lobby.join('b');
    lobby.move('a', -1);
    lobby.move('b', -1);
    expect(lobby.countOf(Team.Home)).toBe(1);
    expect(lobby.seats[1]?.team).toBeUndefined();
  });

  it('can start a computer-only match when nobody has joined', () => {
    const lobby = new TeamLobby(4, 3);
    expect(lobby.canStart).toBe(true);
    expect(lobby.computerOnly).toBe(true);
    lobby.join('a');
    expect(lobby.computerOnly).toBe(false);
  });

  it('can start when everyone has picked a team', () => {
    const lobby = new TeamLobby(4, 3);
    lobby.join('a');
    lobby.join('b');
    lobby.move('a', -1);
    expect(lobby.canStart).toBe(false);
    lobby.move('b', -1);
    expect(lobby.canStart).toBe(true);
  });

  it('forgets a person who leaves', () => {
    const lobby = new TeamLobby(4, 3);
    lobby.join('a');
    lobby.move('a', 1);
    lobby.leave('a');
    expect(lobby.seats).toEqual([]);
    expect(lobby.computerOnly).toBe(true);
  });

  it('tells listeners about every change, and only about changes', () => {
    const lobby = new TeamLobby(4, 3);
    let changes = 0;
    lobby.changed.subscribe(() => changes++);
    lobby.join('a');
    lobby.join('a');
    lobby.move('a', -1);
    lobby.move('a', -1);
    lobby.move('nobody', 1);
    lobby.leave('nobody');
    lobby.leave('a');
    expect(changes).toBe(3);
  });
});
